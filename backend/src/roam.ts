import { z } from 'zod'
import { Prisma } from '../generated/prisma/client'
import { game } from '../config/game'
import { authenticated } from './auth'
import { cityVehicles } from './catalog'
import type { Transaction } from './database'
import { ApiError, type Api, type Ctx, type Services, body, fail, invalid, limit, send } from './http'
import { color, conditions, randomCode, track } from './presence'
import { routeFrom } from './route'
import { Street } from './street'

const { max_players, max_asked, beat_ms, ask_ms, route, silent_ms } = game.roam
const limits = { max_players, max_asked, beat_ms, ask_ms, route }
const cities = new Map(Object.entries(game.roam.cities))
const preferences = z.object({
  car_id: z.string(), color, time_of_day: conditions.default('night'), accepts: z.boolean().default(true),
})
const joinData = preferences.extend({
  city: z.string().max(40), code: z.string().trim().max(8).toUpperCase().nullish(),
})
const changeData = z.object({
  car_id: z.string().optional(), color, time_of_day: conditions.optional(), accepts: z.boolean().optional(),
})
const requestData = z.object({
  kind: z.enum(['sprint', 'course']), time_of_day: conditions.optional(), track_id: track.optional(), route: z.unknown().optional(),
  to: z.array(z.int().positive()).min(1).max(max_asked).refine(ids => new Set(ids).size === ids.length),
})
const coordinate = z.int().min(-100000).max(100000).nullish()
const beatData = z.object({ x: coordinate, z: coordinate })
const busy = '混み合っています。もう一度お試しください'

function cityCar(car: string) {
  if (!cityVehicles.includes(car)) invalid('car_id', 'この乗り物では街を走れません')
}

function identifier(c: Ctx) {
  const id = c.req.param('id') ?? ''
  if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) fail(404, 'Not found.')
  return BigInt(id)
}

type Scene = ReturnType<Street['seenBy']>
type Action = (street: Street, id: number) => Promise<void>
const clock = (s: Services) => s.now?.() ?? Date.now()

/** The lock for all joins protects seat selection across worlds. A heartbeat
 * needs only its own world row. No network notifications inside a transaction. */
async function transact<T>(services: Services, perform: (tx: Transaction, scenes: Street[]) => Promise<T>) {
  const scenes: Street[] = []
  const response = await services.db.$transaction(async tx => {
    let result: T | undefined
    let refusal: ApiError | undefined
    try {
      result = await perform(tx, scenes)
    } catch (error) {
      // Validation happens before changing a seat or challenge. The expirations
      // already settled on the way in must commit even when a request is late.
      if (!(error instanceof ApiError)) throw error
      refusal = error
    }
    for (const s of scenes) await s.save()
    return { result, refusal }
  }).catch(error => {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const adapter = error.meta?.driverAdapterError as { cause?: { originalCode?: string } } | undefined
      const code = adapter?.cause?.originalCode ?? error.meta?.code
      if (error.code === 'P2028' || code === '55P03') fail(503, busy)
    }
    throw error
  })
  for (const s of scenes) s.publish(services.relay)
  if (response.refusal) throw response.refusal
  return response.result!
}

async function join(services: Services, c: Ctx, data: z.infer<typeof joinData>) {
  const { city, code, car_id, time_of_day, accepts } = data
  if (!cities.has(city)) invalid('city', 'この街はまだありません')
  cityCar(car_id)
  const player = c.var.player
  const id = Number(player.id)
  return transact(services, async (tx, scenes) => {
    // Queue at PostgreSQL instead of polling, and leave time for the HTTP response.
    await tx.$executeRaw`SET LOCAL lock_timeout = '5s'`
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('touge:join-street'))`
    const now = clock(services)
    async function load(code: string) {
      const known = scenes.find(s => s.world.code === code)
      if (known) return known.closed ? undefined : known
      const street = await Street.load(tx, code, now)
      if (!street) return
      scenes.push(street)
      await street.settle()
      return street.closed ? undefined : street
    }
    const stale = await tx.roamWorld.findMany({
      where: { city, OR: [{ members: { none: {} } }, { members: { some: { seen_at: { lt: new Date(now - silent_ms) } } } }] },
      select: { code: true }, orderBy: { id: 'asc' },
    })
    for (const world of stale) await load(world.code)
    const current = await tx.roamMember.findUnique({ where: { player_id: player.id }, include: { world: true } })
    let target: Street | undefined
    if (code) {
      target = await load(code)
      if (!target || target.world.city !== city) fail(404, 'この街は見つかりません。コードを確認してください')
      if (!target.member(id) && target.size >= max_players) fail(409, 'この街は満員です（最大' + max_players + '人）')
    } else {
      if (current?.world.city === city) target = await load(current.world.code)
      if (!target) {
        const worlds = await tx.roamWorld.findMany({
          where: { city }, select: { code: true, _count: { select: { members: true } } },
          orderBy: [{ members: { _count: 'desc' } }, { id: 'asc' }],
        })
        for (const world of worlds) {
          if (world._count.members < max_players) target = await load(world.code)
          if (target) break
        }
      }
    }
    if (!target) {
      let code = randomCode(5)
      while (await tx.roamWorld.findUnique({ where: { code } })) code = randomCode(5)
      target = new Street(tx, await tx.roamWorld.create({ data: { city, code, created_at: new Date(now) } }), now)
      scenes.push(target)
    }
    if (current && current.world.code !== target.world.code) {
      const old = await load(current.world.code)
      await old?.unseat(id)
    }
    return target.seat(player, { car_id, color: data.color ?? null, time_of_day, accepts })
  })
}

async function change(services: Services, c: Ctx, action: Action, coords?: z.infer<typeof beatData>, target?: bigint) {
  const me = Number(c.var.player.id)
  const code = c.req.param('code')!.toUpperCase()
  return transact(services, async (tx, scenes) => {
    const street = await Street.load(tx, code, clock(services), target)
    if (street) {
      scenes.push(street)
      await street.settle(me)
    }
    if (!street || street.closed || !street.member(me)) {
      if (await tx.roamMember.findUnique({ where: { player_id: c.var.player.id } })) fail(410, 'いまは別の街にいます')
      if (!street || street.closed) fail(404, 'この街はもうありません')
      fail(403, 'この街にはもう席がありません')
    }
    await street.beat(me, coords?.x, coords?.z)
    await action(street, me)
    return street.seenBy(me)
  })
}

export function registerRoam(api: Api, services: Services) {
  const { db } = services
  const guarded = [authenticated(services), limit('roam', 60, 10, 120)] as const
  let tally: { until: number, data: object } | undefined
  api.get('/roam', async c => {
    const now = clock(services)
    if (tally && tally.until > now) return send(c, tally.data)
    const counts = await db.$queryRaw<{ city: string, players: number, worlds: number }[]>`
      SELECT city, COUNT(*)::int AS players, COUNT(DISTINCT w.id)::int AS worlds
      FROM roam_members m JOIN roam_worlds w ON w.id=m.roam_world_id
      WHERE seen_at >= ${new Date(now - silent_ms)} GROUP BY city`
    const entries = [...cities].map(([id, city]) => {
      const row = counts.find(r => r.city === id)
      return { id, name: city.name, players: row?.players ?? 0, worlds: row?.worlds ?? 0 }
    })
    const data = { players: entries.reduce((n, s) => n + s.players, 0), cities: entries }
    tally = { until: now + 10_000, data }
    return send(c, data)
  })
  const scene = (c: Ctx, state: Scene, joined = false) => send(c, {
    ...state, ...(joined && { limits }), server_time_ms: clock(services),
    server_took_ms: Math.max(0, Math.round(performance.now() - c.var.started)),
  })

  api.post('/roam/join', ...guarded, limit('roam-join', 24, 10, 20), async c =>
    scene(c, await join(services, c, await body(c, joinData)), true))
  api.patch('/roam/:code/me', ...guarded, async c => {
    const data = await body(c, changeData)
    if (data.car_id !== undefined) cityCar(data.car_id)
    return scene(c, await change(services, c, (s, id) => s.alter(id, data)))
  })
  api.delete('/roam/:code/me', ...guarded, async c => {
    await change(services, c, (s, id) => s.unseat(id))
    return send(c, { left: true })
  })
  api.post('/roam/:code/beat', ...guarded, async c =>
    scene(c, await change(services, c, async () => {}, await body(c, beatData))))
  api.post('/roam/:code/challenges', ...guarded, async c => {
    const data = await body(c, requestData)
    if (data.kind === 'course' && !data.track_id) invalid('track_id', 'コースを指定してください')
    return scene(c, await change(services, c, (s, id) => {
      const time = data.time_of_day ?? s.member(id)!.time_of_day
      const path = data.kind === 'sprint' ? routeFrom(data.route, cities.get(s.world.city)!) : null
      return s.ask(id, data.to, time, path, path ? null : data.track_id!)
    }))
  })
  api.post('/roam/:code/challenges/:id/answer', ...guarded, async c => {
    const target = identifier(c)
    const { accept } = await body(c, z.object({ accept: z.boolean() }))
    return scene(c, await change(services, c, (s, id) => s.answer(id, target, accept), undefined, target))
  })
  api.delete('/roam/:code/challenges/:id', ...guarded, async c => {
    const target = identifier(c)
    return scene(c, await change(services, c, (s, id) => s.withdraw(id, target), undefined, target))
  })
  api.post('/roam/:code/battles/:id/finish', ...guarded, async c => {
    const target = identifier(c)
    const { time_ms } = await body(c, z.object({ time_ms: z.int().positive().max(86400_000) }))
    return scene(c, await change(services, c, (s, id) => s.finish(id, target, time_ms), undefined, target))
  })
  api.post('/roam/:code/battles/:id/retire', ...guarded, async c => {
    const target = identifier(c)
    return scene(c, await change(services, c, (s, id) => s.retire(id, target), undefined, target))
  })
}
