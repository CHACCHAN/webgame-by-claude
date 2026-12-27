import { z } from 'zod'
import { game } from '../config/game'
import type { Prisma } from '../generated/prisma/client'
import { allowed, openCars, openTracks, vehiclesFor } from './catalog'
import type { Transaction } from './database'
import { type Api, type Services, body, fail, invalid, send } from './http'
import { car, color, conditions, randomCode, registerPresence, track } from './presence'

const { max_players, min_players_to_start, room_ttl_minutes, start_delay_ms } = game.online
const choice = z.object({ car_id: car, color })
const setup = z.object({ track_id: track.optional(), time_of_day: conditions.optional() })
const create = choice.extend({ track_id: track, time_of_day: conditions.default('night') })
const update = choice.partial().extend({
  loaded: z.boolean().optional(), ready: z.boolean().optional(), track_id: z.string().max(64).optional(),
})
const include = {
  seats: { include: { player: { select: { name: true } } }, orderBy: { slot: 'asc' } },
} as const
type Room = Prisma.RoomGetPayload<{ include: typeof include }>
type Seat = Room['seats'][number]
type Options = z.infer<typeof setup>
const channel = (code: string) => 'presence-room.' + code

function snapshot(room: Room) {
  const { code, track_id, time_of_day, status, race_no, host_player_id: host_id, start_at_ms } = room
  return {
    code, track_id, time_of_day, status, race_no, host_id, start_at_ms, server_time_ms: Date.now(), max_players,
    players: room.seats.map(({ player_id: id, player, car_id, color, slot, loaded, ready, finish_ms }) =>
      ({ id, name: player.name, car_id, color, slot, loaded, ready, finish_ms })),
  }
}

function offered(car: string, track: string) {
  if (!allowed(car, track)) invalid('car_id', openCars.get(car)?.name + 'はこのコースでは走れません')
}

function seatFor(room: Room, player: bigint) {
  const seat = room.seats.find(s => s.player_id === player)
  if (!seat) fail(403, 'このルームのメンバーではありません')
  return seat
}

function waitFor(room: Room) {
  if (room.seats.length < min_players_to_start) return min_players_to_start + '人以上そろうとスタートできます'
  const loading = room.seats.filter(s => !s.loaded).map(s => s.player.name)
  if (loading.length) return loading.join('、') + ' がコースを読み込んでいます'
  const count = room.seats.filter(s => !s.ready && s.player_id !== room.host_player_id).length
  if (count) return 'まだ準備完了になっていないプレイヤーがいます（あと' + count + '人）'
}

async function locked(tx: Transaction, code: string) {
  await tx.$queryRaw`SELECT id FROM rooms WHERE code = ${code} FOR UPDATE`
  const room = await tx.room.findUnique({ where: { code }, include })
  if (!room) fail(404, 'ルームが見つかりません')
  return room
}

export async function expireRooms(tx: Transaction, now: number) {
  const cutoff = new Date(now - room_ttl_minutes * 60_000)
  return tx.$queryRaw<{ code: string }[]>`DELETE FROM rooms WHERE updated_at < ${cutoff} RETURNING code`
}

export async function openRoom(tx: Transaction, host: bigint, options: z.infer<typeof create>) {
  const { track_id, time_of_day, car_id, color } = options
  offered(car_id, track_id)
  const created_at = new Date()
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = randomCode(4)
    const [room] = await tx.room.createManyAndReturn({
      data: [{ code, host_player_id: host, track_id, time_of_day, created_at }], skipDuplicates: true,
    })
    if (!room) continue
    await tx.roomPlayer.create({ data: { room_id: room.id, player_id: host, car_id, color, slot: 0, created_at } })
    return room
  }
  fail(503, 'ルームを作成できませんでした')
}

/** Read the course and seats while the room is locked, publish only committed states. */
class Changes {
  rooms = new Set<string>()
  removed: { code: string, player?: bigint }[] = []
  constructor(readonly tx: Transaction, private relay: Services['relay']) {}

  async remove(room: Room, ids: bigint[]) {
    const staying = room.seats.filter(s => !ids.includes(s.player_id))
    this.rooms.add(room.code)
    if (!staying.length) {
      await this.tx.room.delete({ where: { id: room.id } })
      this.removed.push({ code: room.code })
      return null
    }
    await this.tx.roomPlayer.deleteMany({ where: { room_id: room.id, player_id: { in: ids } } })
    for (const player of ids) this.removed.push({ code: room.code, player })
    return this.tx.room.update({
      where: { id: room.id }, include,
      data: {
        host_player_id: ids.includes(room.host_player_id) ? staying[0].player_id : room.host_player_id,
        status: room.status === 'racing' && staying.every(s => s.finish_ms !== null) ? 'finished' : room.status,
        updated_at: new Date(),
      },
    })
  }

  async leaveOthers(player_id: bigint, except?: string) {
    const seats = await this.tx.roomPlayer.findMany({ where: { player_id }, select: { room: { select: { code: true } } } })
    for (const { room: { code } } of seats) {
      if (code === except) continue
      const room = await locked(this.tx, code)
      if (room.seats.some(s => s.player_id === player_id)) await this.remove(room, [player_id])
    }
  }

  async prune(room: Room, keep?: bigint) {
    if (!this.relay.enabled) return room
    const ids = room.seats.filter(s => s.player_id !== keep && s.updated_at &&
      s.updated_at.getTime() < Date.now() - 30_000 && !this.relay.has(channel(room.code), s.player_id))
      .map(s => s.player_id)
    return ids.length ? this.remove(room, ids) : room
  }

  async settings(room: Room, data: Options, rematch: boolean) {
    const track_id = data.track_id ?? room.track_id
    const time_of_day = data.time_of_day ?? room.time_of_day
    const courseChanged = track_id !== room.track_id
    if (courseChanged) {
      const cars = vehiclesFor(track_id)
      await this.tx.roomPlayer.updateMany({
        where: { room_id: room.id, car_id: { notIn: cars } }, data: { car_id: cars[0], color: null },
      })
    }
    if (courseChanged || time_of_day !== room.time_of_day || rematch) {
      await this.tx.roomPlayer.updateMany({
        where: { room_id: room.id },
        data: { ready: false, loaded: courseChanged ? false : undefined, finish_ms: rematch ? null : undefined },
      })
    }
    await this.tx.room.update({
      where: { id: room.id }, data: { track_id, time_of_day, ...(rematch && { status: 'waiting', start_at_ms: null }) },
    })
  }
}

export function registerRooms(api: Api, services: Services) {
  const { db, relay } = services
  const guarded = registerPresence(api, services)

  async function mutate(action: (changes: Changes) => Promise<string>, switchRooms = false) {
    const { states, removed, result } = await db.$transaction(async tx => {
      // A driver switching rooms must not end up in two seats. Serialize just these multi-room writes.
      if (switchRooms) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('touge:switch-room'))`
      const changes = new Changes(tx, relay)
      const code = await action(changes)
      changes.rooms.add(code)
      const rooms = await tx.room.findMany({ where: { code: { in: [...changes.rooms] } }, include })
      const states = rooms.map(snapshot)
      return { states, removed: changes.removed, result: states.find(r => r.code === code) }
    })
    for (const room of states) relay.publish(channel(room.code), 'room.updated', { room })
    for (const { code, player } of removed) relay.evict(channel(code), player)
    return result
  }

  async function edit(code: string, id: bigint, fn: (change: Changes, room: Room, seat: Seat) => Promise<void>) {
    return mutate(async changes => {
      const room = await locked(changes.tx, code.toUpperCase())
      await fn(changes, room, seatFor(room, id))
      await changes.tx.room.updateMany({ where: { id: room.id }, data: { updated_at: new Date() } })
      return room.code
    })
  }

  api.post('/rooms', ...guarded, async c => {
    const data = await body(c, create)
    const state = await mutate(async changes => {
      changes.removed.push(...await expireRooms(changes.tx, Date.now()))
      await changes.leaveOthers(c.var.player.id)
      return (await openRoom(changes.tx, c.var.player.id, data)).code
    }, true)
    return send(c, state, 201)
  })
  api.get('/rooms/:code', ...guarded, async c => {
    const code = c.req.param('code').toUpperCase()
    const room = await db.room.findUnique({ where: { code }, include })
    if (!room) fail(404, 'ルームが見つかりません')
    return send(c, snapshot(room))
  })
  api.post('/rooms/:code/join', ...guarded, async c => {
    const choiceData = await body(c, choice)
    const player_id = c.var.player.id
    const code = c.req.param('code').toUpperCase()
    const state = await mutate(async changes => {
      const { tx } = changes
      let room = await locked(tx, code)
      const seated = room.seats.find(s => s.player_id === player_id)
      if (seated) {
        await tx.roomPlayer.update({ where: { id: seated.id }, data: { ready: false, loaded: false } })
        return code
      }
      if (room.status !== 'waiting') fail(409, 'このルームはレース中です')
      if (room.seats.length >= max_players) {
        const trimmed = await changes.prune(room)
        if (!trimmed) return code
        room = trimmed
      }
      if (room.seats.length >= max_players) fail(409, 'このルームは満員です（最大' + max_players + '人）')
      await changes.leaveOthers(player_id, code)
      const vehicle = allowed(choiceData.car_id, room.track_id)
        ? choiceData : { car_id: vehiclesFor(room.track_id)[0], color: null }
      let slot = 0
      while (room.seats.some(s => s.slot === slot)) slot++
      await tx.roomPlayer.create({ data: { room_id: room.id, player_id, ...vehicle, slot, created_at: new Date() } })
      await tx.room.update({ where: { id: room.id }, data: { updated_at: new Date() } })
      return code
    }, true)
    if (!state) fail(404, 'ルームが見つかりません')
    return send(c, state)
  })

  api.patch('/rooms/:code/me', ...guarded, async c => {
    const data = await body(c, update)
    if (data.car_id === undefined && data.color === undefined && data.loaded === undefined && data.ready === undefined) {
      invalid('car_id', '車両を指定してください')
    }
    const state = await edit(c.req.param('code'), c.var.player.id, async ({ tx }, room, seat) => {
      if ((data.car_id || data.color !== undefined) && room.status === 'racing') fail(409, 'レース中は車を変更できません')
      const values: Prisma.RoomPlayerUpdateInput = {}
      if (data.car_id && data.car_id !== seat.car_id) {
        offered(data.car_id, room.track_id)
        values.car_id = data.car_id
        values.color = null
        values.ready = false
      }
      if (data.color !== undefined) values.color = data.color
      const stale = data.track_id !== undefined && data.track_id !== room.track_id
      if (data.loaded !== undefined && !(data.loaded && stale)) {
        values.loaded = data.loaded
        if (!data.loaded) values.ready = false
      }
      if (data.ready !== undefined) {
        if (data.ready && room.status !== 'waiting') fail(409, '準備完了にできるのはレースの前だけです')
        if (data.ready && !(values.loaded ?? seat.loaded)) fail(409, 'コースの読み込みが終わってから準備完了にできます')
        values.ready = data.ready
      }
      await tx.roomPlayer.update({ where: { id: seat.id }, data: values })
    })
    return send(c, state)
  })

  api.patch('/rooms/:code', ...guarded, async c => {
    const data = await body(c, setup)
    if (!data.track_id && !data.time_of_day) invalid('track_id', 'コースか時間帯・天候を指定してください')
    const state = await edit(c.req.param('code'), c.var.player.id, async (change, room) => {
      if (room.host_player_id !== c.var.player.id) fail(403, 'コースと天候を変更できるのはホストだけです')
      if (room.status !== 'waiting') fail(409, 'コースと天候を変更できるのはレースの前だけです')
      await change.settings(room, data, false)
    })
    return send(c, state)
  })

  api.post('/rooms/:code/kick', ...guarded, async c => {
    const { player_id } = await body(c, z.object({ player_id: z.int().positive() }))
    const id = BigInt(player_id)
    const state = await edit(c.req.param('code'), c.var.player.id, async (change, room) => {
      if (room.host_player_id !== c.var.player.id) fail(403, 'メンバーを外せるのはホストだけです')
      if (room.status !== 'waiting') fail(409, 'メンバーを外せるのはレースの前だけです')
      if (id === room.host_player_id || !room.seats.some(s => s.player_id === id)) fail(404, 'そのプレイヤーはこのルームにいません')
      await change.remove(room, [id])
    })
    return send(c, state)
  })

  api.post('/rooms/:code/leave', ...guarded, async c => {
    await edit(c.req.param('code'), c.var.player.id, async (change, room) => {
      await change.remove(room, [c.var.player.id])
    })
    return send(c, { left: true })
  })

  api.post('/rooms/:code/start', ...guarded, async c => {
    let blocked: string | undefined
    const state = await edit(c.req.param('code'), c.var.player.id, async (change, room) => {
      if (room.host_player_id !== c.var.player.id) fail(403, 'スタートできるのはホストだけです')
      if (room.status === 'racing') fail(409, 'すでにレース中です')
      if (waitFor(room)) {
        const active = await change.prune(room, room.host_player_id)
        // Keep the removal of disconnected seats even if another driver has yet to load.
        blocked = waitFor(active ?? room)
        if (blocked) return
      }
      await change.tx.roomPlayer.updateMany({ where: { room_id: room.id }, data: { finish_ms: null, ready: false } })
      await change.tx.room.update({ where: { id: room.id }, data: {
        status: 'racing', race_no: { increment: 1 }, start_at_ms: BigInt(Date.now() + start_delay_ms),
      } })
    })
    if (blocked) fail(409, blocked)
    return send(c, state)
  })

  api.post('/rooms/:code/finish', ...guarded, async c => {
    const { race_no, time_ms } = await body(c, z.object({ race_no: z.int(), time_ms: z.int() }))
    const state = await edit(c.req.param('code'), c.var.player.id, async ({ tx }, room, seat) => {
      const track = openTracks.get(room.track_id)
      if (!track) fail(409, 'このコースはいま走れません')
      if (time_ms < track.min_time_ms || time_ms > track.max_time_ms) invalid('time_ms')
      if (room.status !== 'racing' || race_no !== room.race_no) fail(409, 'このレースはもう終わっています')
      if (seat.finish_ms === null) await tx.roomPlayer.update({ where: { id: seat.id }, data: { finish_ms: time_ms } })
      if (room.seats.every(s => s.id === seat.id || s.finish_ms !== null)) {
        await tx.room.update({ where: { id: room.id }, data: { status: 'finished' } })
      }
    })
    return send(c, state)
  })

  api.post('/rooms/:code/rematch', ...guarded, async c => {
    const data = await body(c, setup)
    const state = await edit(c.req.param('code'), c.var.player.id, async (change, room) => {
      if (room.host_player_id !== c.var.player.id) fail(403, 'ホストだけが操作できます')
      await change.settings(room, data, true)
    })
    return send(c, state)
  })
}
