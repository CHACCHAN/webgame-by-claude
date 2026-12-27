import { z } from 'zod'
import type { Prisma, RoamChallenge, RoamBattle } from '../generated/prisma/client'
import { layout } from './route'

export const withDriver = { player: { select: { name: true, battle_wins: true, battle_losses: true } } } as const
export type Seat = Prisma.RoamMemberGetPayload<{ include: typeof withDriver }>

const answers = z.array(z.object({ id: z.int(), accept: z.boolean().nullable(), at: z.int().nullable() }))
const grid = z.array(z.object({
  id: z.int(), name: z.string(), car_id: z.string(), color: z.string().nullable(), slot: z.int(),
  finish_ms: z.int().nullable(), retired: z.boolean(), place: z.int().nullable(),
}))

export function challenge(row: RoamChallenge) {
  return { ...row, asked: answers.parse(row.asked), route: layout.nullable().parse(row.route) }
}
export function battle(row: RoamBattle) {
  return { ...row, racers: grid.parse(row.racers), route: layout.parse(row.route) }
}
export type Challenge = ReturnType<typeof challenge>
export type Battle = ReturnType<typeof battle>
export type Racer = Battle['racers'][number]

export const running = (racer: Racer) => !racer.retired && racer.finish_ms === null
export const holds = (c: Challenge, id: number) => c.status === 'open' &&
  (Number(c.from_player_id) === id || c.asked.some(r => r.id === id && r.accept !== false))

export function publicSeat(seat: Seat) {
  const { player_id: id, player, slot, car_id, color, time_of_day, accepts, x, z, since_ms } = seat
  return { id, name: player.name, slot, car_id, color, time_of_day, accepts, x, z, since_ms,
    wins: player.battle_wins, losses: player.battle_losses }
}

/** A course room code goes in the HTTP response for participants only. Never put it on the street channel. */
export function publicChallenge(c: Challenge, viewer?: number) {
  const { id, kind, status, time_of_day, route, track_id, expires_at_ms, battle_id, from_player_id: from } = c
  const to = c.asked.map(({ id, accept }) => ({ id, accept }))
  const invited = viewer !== undefined && (viewer === Number(from) || to.some(a => a.id === viewer && a.accept))
  return { id, from, to, kind, status, time_of_day, route, track_id, expires_at_ms, battle_id,
    room_code: invited ? c.room_code : null }
}

export function publicBattle(b: Battle) {
  const { id, status, seed, time_of_day, route, racers, start_at_ms, ends_at_ms } = b
  return { id, status, seed, time_of_day, route, racers, start_at_ms, ends_at_ms }
}
