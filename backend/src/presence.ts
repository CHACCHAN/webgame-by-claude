import { randomInt } from 'node:crypto'
import { z } from 'zod'
import { game } from '../config/game'
import { authenticated } from './auth'
import { openCars, openTracks } from './catalog'
import { type Api, type Services, body, fail, limit, send } from './http'

export const color = z.string().regex(/^#[0-9a-f]{6}$/i).toLowerCase().nullish()
export const track = z.string().refine(id => openTracks.has(id))
export const car = z.string().refine(id => openCars.has(id))
export const conditions = z.enum(game.times_of_day)

export function randomCode(size: 4 | 5) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: size }, () => alphabet[randomInt(alphabet.length)]).join('')
}

/** Membership is checked on every subscription, including reconnects. */
export function registerPresence(api: Api, services: Services) {
  const { db, relay } = services
  const guarded = [authenticated(services), limit('rooms', 1200, 60, 240)] as const
  api.post('/broadcasting/auth', ...guarded, async c => {
    const { socket_id, channel_name } = await body(c, z.object({
      socket_id: z.string().max(48).regex(/^\d+\.\d+$/), channel_name: z.string().max(64),
    }))
    const match = /^presence-(room|roam)\.([A-Z0-9]{4,8})$/.exec(channel_name)
    if (!match) fail(403, 'Unknown channel.')
    const { id: player_id, name } = c.var.player
    const code = match[2]
    const seat = match[1] === 'roam'
      ? await db.roamMember.findFirst({ where: { player_id, world: { code } } })
      : await db.roomPlayer.findFirst({ where: { player_id, room: { code } } })
    if (!seat) fail(403, 'Not a member of this room.')
    if (!relay.enabled) fail(503, 'Realtime play is disabled.')
    return send(c, relay.authorize(socket_id, channel_name, {
      user_id: String(player_id), user_info: { name, car_id: seat.car_id, slot: seat.slot },
    }))
  })
  return guarded
}
