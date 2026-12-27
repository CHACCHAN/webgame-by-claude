import { randomBytes } from 'node:crypto'
import { z } from 'zod'
import type { Player } from '../generated/prisma/client'
import { authenticated } from './auth'
import { allowed, trackIds, vehiclesFor } from './catalog'
import { chars } from './config'
import { type Api, type Services, body, fail, hash, limit, publicPlayer, send } from './http'

const guests = { oidc_sub: null, is_bot: false }
const registration = z.object({
  name: z.string().trim().regex(/^[\p{L}\p{N} _.-]+$/u).refine(name => chars(name) <= 16),
})
const saveData = z.object({
  rev: z.int().min(0).max(2147483646),
  save: z.record(z.string(), z.unknown()).refine(obj => Object.keys(obj).length > 0),
})

function member(player: Player) {
  if (!player.oidc_sub) fail(403, 'Members only.')
  return player
}

function saved({ save_rev, save }: Pick<Player, 'save_rev' | 'save'>) {
  return { rev: save_rev, save: save === null ? null : JSON.parse(save) }
}

export function registerPlayers(api: Api, services: Services) {
  const auth = authenticated(services)
  const { db } = services
  api.post('/players', limit('guests', 10), async c => {
    const { name } = await body(c, registration)
    const token = randomBytes(36).toString('base64url')
    const now = new Date()
    const expires_at = new Date(now.getTime() + 86400_000)
    const [, , player] = await db.$transaction([
      db.player.deleteMany({ where: {
        ...guests, token_expires_at: { lt: new Date(now.getTime() - 2 * 86400_000) }, runs: { none: {} },
      } }),
      db.runtimeEntry.deleteMany({ where: { expires_at: { lt: now } } }),
      db.player.create({ data: { name, token_hash: hash(token), token_expires_at: expires_at, created_at: now } }),
    ])
    return send(c, { ...publicPlayer(player), token, expires_at }, 201)
  })

  api.get('/players/me', auth, async c => {
    const player = c.var.player
    const player_id = player.id
    const grouped = await db.run.groupBy({
      by: ['track_id', 'car_id'], where: { player_id, track_id: { in: trackIds } },
      _min: { time_ms: true }, _count: true,
    })
    const bests = grouped.filter(r => allowed(r.car_id, r.track_id)).map(r => ({
      track_id: r.track_id, car_id: r.car_id, best_ms: r._min.time_ms, runs: r._count,
    }))
    const best = await Promise.all(trackIds.map(track_id => db.run.findFirst({
      where: { player_id, track_id, car_id: { in: vehiclesFor(track_id) } },
      orderBy: [{ time_ms: 'asc' }, { id: 'asc' }],
      select: {
        id: true, track_id: true, car_id: true, time_ms: true, sector_ms: true, created_at: true,
        ghost: { select: { id: true } },
      },
    })))
    return send(c, {
      ...publicPlayer(player), member: !!player.oidc_sub,
      battles: { wins: player.battle_wins, losses: player.battle_losses }, bests,
      best_runs: best.filter(r => r !== null).map(({ id, ghost, ...run }) => ({
        run_id: id, ...run, has_ghost: !!ghost,
      })),
    })
  })

  api.patch('/players/me', auth, limit('name', 20), async c => {
    if (c.var.player.oidc_sub) fail(403, 'A member is named in Authentik.')
    const data = await body(c, registration)
    return send(c, publicPlayer(await db.player.update({ where: { id: c.var.player.id }, data })))
  })

  api.get('/players/me/save', auth, c => send(c, saved(member(c.var.player))))
  api.put('/players/me/save', auth, limit('save', 30), async c => {
    const player = member(c.var.player)
    const { rev, save } = await body(c, saveData)
    // Merge top-level fields so an old client cannot wipe newly added parts of a save.
    const next = JSON.stringify({ ...saved(player).save, ...save })
    if (Buffer.byteLength(next) > 65_536) fail(413, 'The save data is too large.')
    if (rev === player.save_rev) {
      const { count } = await db.player.updateMany({
        where: { id: player.id, save_rev: rev }, data: { save: next, save_rev: rev + 1 },
      })
      if (count) return send(c, { rev: rev + 1 })
    }
    return send(c, saved(await db.player.findUniqueOrThrow({ where: { id: player.id } })), 409)
  })

  api.post('/auth/claim', auth, limit('claim', 10), async c => {
    const player = member(c.var.player)
    const { token } = await body(c, z.object({ token: z.string().min(1).max(128) }))
    const claimed = await db.$transaction(async tx => {
      // Consume the pass before moving anything, so simultaneous claims cannot both transfer wins.
      const [guest] = await tx.player.updateManyAndReturn({
        where: { ...guests, token_hash: hash(token) }, data: { token_hash: null },
      })
      if (!guest) return 0
      const moved = await tx.run.updateMany({ where: { player_id: guest.id }, data: { player_id: player.id } })
      await tx.player.update({ where: { id: player.id }, data: {
        battle_wins: { increment: guest.battle_wins }, battle_losses: { increment: guest.battle_losses },
      } })
      const removed = await tx.player.deleteMany({ where: {
        id: guest.id, seats: { none: {} }, rooms: { none: {} }, membership: null,
      } })
      if (!removed.count) await tx.player.update({
        where: { id: guest.id }, data: { battle_wins: 0, battle_losses: 0 },
      })
      return moved.count
    })
    return send(c, { claimed })
  })
}
