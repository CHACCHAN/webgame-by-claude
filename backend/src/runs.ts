import { z } from 'zod'
import { game } from '../config/game'
import { Prisma } from '../generated/prisma/client'
import { authenticated } from './auth'
import { allowed, openTracks, vehiclesFor } from './catalog'
import { type Api, type Services, body, fail, invalid, limit, parse, send } from './http'

const ghostData = z.object({
  format: z.int().min(1).max(100),
  interval_ms: z.int().min(game.ghost.min_interval_ms).max(game.ghost.max_interval_ms),
  frame_count: z.int().min(2),
  data: z.string().min(1).max(game.ghost.max_base64_length).base64(),
})
const submission = z.object({
  track_id: z.string().max(40), car_id: z.string().max(40),
  mode: z.enum(game.modes), time_ms: z.int().positive(), sector_ms: z.array(z.int().positive()).max(32),
  rival_level: z.enum(['rookie', 'ace', 'legend']).nullish(), rival_won: z.boolean().nullish(),
  client_version: z.string().max(20).nullish(), ghost: ghostData.nullish(),
})

function validate({ track_id, car_id, time_ms, sector_ms, ghost }: z.infer<typeof submission>) {
  const track = openTracks.get(track_id)
  if (!track) invalid('track_id', 'Unknown track.')
  if (!allowed(car_id, track_id)) invalid('car_id', 'This vehicle does not run on this track.')
  if (time_ms < track.min_time_ms || time_ms > track.max_time_ms) {
    invalid('time_ms', 'The time is outside the plausible range for this track.')
  }
  if (sector_ms.length !== track.sectors || sector_ms.at(-1) !== time_ms ||
      sector_ms.some((split, i) => i > 0 && split <= sector_ms[i - 1])) {
    invalid('sector_ms', 'Expected increasing sector splits ending at the finish time.')
  }
  if (ghost) {
    const expected = time_ms / ghost.interval_ms
    if (Math.abs(ghost.frame_count - expected) > Math.max(10, expected * 0.05)) {
      invalid('ghost.frame_count', 'Ghost length does not match the run time.')
    }
  }
}

interface Entry {
  run_id: bigint, player_id: bigint, player_name: string, is_bot: boolean, is_member: boolean,
  car_id: string, mode: string, time_ms: number, sector_ms: number[], has_ghost: boolean, created_at: Date | null
}

export function registerRuns(api: Api, services: Services) {
  const { db } = services
  api.post('/runs', authenticated(services), limit('runs', 30), async c => {
    const data = await body(c, submission)
    validate(data)
    const { ghost, ...record } = data
    const { track_id, time_ms } = record
    const player_id = c.var.player.id
    const cars = vehiclesFor(track_id)
    const result = await db.$transaction(async tx => {
      // Two tabs finishing together must observe different previous bests.
      await tx.$queryRaw`SELECT id FROM players WHERE id = ${player_id} FOR UPDATE`
      const { _min } = await tx.run.aggregate({
        where: { player_id, track_id, car_id: { in: cars } }, _min: { time_ms: true },
      })
      const run = await tx.run.create({ data: {
        ...record, player_id, created_at: new Date(),
        ghost: ghost ? { create: { ...ghost, created_at: new Date() } } : undefined,
      } })
      const best = Math.min(time_ms, _min.time_ms ?? Infinity)
      const [rank] = await tx.$queryRaw<{ rank: bigint, total_players: bigint }[]>`
        SELECT 1 + COUNT(DISTINCT player_id) FILTER (WHERE time_ms < ${best}) AS rank,
          COUNT(DISTINCT player_id) AS total_players
        FROM runs WHERE track_id = ${track_id} AND car_id IN (${Prisma.join(cars)})`
      return {
        run_id: run.id, time_ms, previous_best_ms: _min.time_ms,
        is_personal_best: _min.time_ms === null || time_ms < _min.time_ms, ...rank,
      }
    })
    return send(c, result, 201)
  })

  api.get('/runs/:id/ghost', async c => {
    const id = c.req.param('id')
    if (!/^[1-9]\d{0,15}$/.test(id) || !Number.isSafeInteger(Number(id))) fail(404, 'Unknown run.')
    const run = await db.run.findUnique({
      where: { id: BigInt(id) }, include: { player: { select: { name: true } }, ghost: true },
    })
    if (!run || !allowed(run.car_id, run.track_id)) fail(404, 'Unknown run.')
    if (!run.ghost) fail(404, 'This run has no ghost recording.')
    const { format, interval_ms, frame_count, data } = run.ghost
    const { track_id, car_id, time_ms, sector_ms } = run
    return send(c, {
      run_id: run.id, player_name: run.player.name, track_id, car_id, time_ms, sector_ms,
      format, interval_ms, frame_count, data,
    })
  })

  api.get('/tracks/:track/leaderboard', async c => {
    const track_id = c.req.param('track')
    if (!openTracks.has(track_id)) fail(404, 'Unknown track.')
    const { car_id, limit } = parse(z.object({
      car_id: z.string().optional(), limit: z.coerce.number().int().min(1).max(100).default(50),
    }), c.req.query())
    if (car_id !== undefined && !allowed(car_id, track_id)) invalid('car_id')
    const cars = car_id ? [car_id] : vehiclesFor(track_id)
    // Pick each driver's first fastest lap in PostgreSQL, before applying the global limit.
    const rows = await db.$queryRaw<Entry[]>`
      SELECT r.id AS run_id, r.player_id, p.name AS player_name, p.is_bot, p.oidc_sub IS NOT NULL AS is_member,
             r.car_id, r.mode, r.time_ms, r.sector_ms, g.id IS NOT NULL AS has_ghost, r.created_at
      FROM (
        SELECT DISTINCT ON (player_id) * FROM runs
        WHERE track_id = ${track_id} AND car_id IN (${Prisma.join(cars)})
        ORDER BY player_id, time_ms, id
      ) r JOIN players p ON p.id = r.player_id LEFT JOIN ghosts g ON g.run_id = r.id
      ORDER BY r.time_ms, r.id LIMIT ${limit}`
    return send(c, { track_id, car_id: car_id ?? null, entries: rows.map((run, i) => ({ rank: i + 1, ...run })) })
  })
}
