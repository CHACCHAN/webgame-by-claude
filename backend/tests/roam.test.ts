import { expect, test } from 'bun:test'
import { floorMs } from '../src/route'
import { harness, isolatedDatabase } from './support'

const db = await isolatedDatabase()
const choice = { city: 'shinjuku', car_id: 'hayate' }
const route = {
  start: [0.5, -1.25, 1.5708], points: [[0, 0], [500, 0], [1000, 0]], length_m: 1000, checkpoints: [300, 700], laps: 1,
}

async function street(n = 2) {
  const h = harness(db, { REALTIME_KEY: 'sample', REALTIME_SECRET: 'test-only' })
  let now = Math.floor(Date.now() / 1000) * 1000
  h.services.now = () => now
  const advance = (ms: number) => { now += ms }
  const guests = []
  await db.player.createMany({ data: Array.from({ length: 7 }, () => ({ name: 'CPU', is_bot: true })) })
  for (let i = 0; i < n; i++) guests.push(await h.guest(String.fromCharCode(65 + i), '192.0.2.' + (i + 1)))
  const players = [...guests]
  const id = (i: number) => players[i].id
  const token = (i: number) => players[i].token
  const join = (i: number, options = {}, status = 200) =>
    h.json(status, 'POST', '/roam/join', { ...choice, ...options }, token(i), '192.0.2.' + (i + 1))
  const initial = await join(0, { color: '#1E5AA8', time_of_day: 'dawn' })
  const code = initial.code as string
  const base = '/roam/' + code
  for (let i = 1; i < n; i++) await join(i)
  const api = (i: number, action: string, data = {}, status = 200, method = 'POST') =>
    h.json(status, method, base + '/' + action, data, token(i), '192.0.2.' + (i + 1))
  const beat = (i: number, options = {}, status = 200) => api(i, 'beat', options, status)
  const change = (i: number, options: object, status = 200) => api(i, 'me', options, status, 'PATCH')
  const leave = (i: number) => api(i, 'me', {}, 200, 'DELETE')
  const ask = (i: number, to: number[], options = {}, status = 200) =>
    api(i, 'challenges', { to: to.map(id), kind: 'sprint', route, time_of_day: 'rain', ...options }, status)
  const answer = (i: number, accept = true, status = 200, target = 1) =>
    api(i, 'challenges/' + target + '/answer', { accept }, status)
  const withdraw = (i: number, target: number, status = 200) => api(i, 'challenges/' + target, {}, status, 'DELETE')
  const finish = (i: number, time_ms: number, status = 200) => api(i, 'battles/1/finish', { time_ms }, status)
  const retire = (i: number, status = 200) => api(i, 'battles/1/retire', {}, status)
  return { ...h, players, id, token, join, initial, code, base, advance, beat, change, leave, ask, answer, withdraw, finish, retire }
}

test('street membership, public totals, personal choices, locations, revisions and channel signatures', async () => {
  const { initial, join, code, json, id, token, beat, change, leave, advance } = await street()
  expect(initial.code).toMatch(/^[A-HJ-NP-Z2-9]{5}$/)
  expect(initial).toMatchObject({
    channel: 'presence-roam.' + code, rev: 1, me: id(0), battles: [], challenges: [],
    limits: { max_players: 24, beat_ms: 25000, route: { max_points: 200 } },
  })
  expect(initial.members[0]).toMatchObject({ name: 'A', slot: 0, color: '#1e5aa8', accepts: true, x: null, time_of_day: 'dawn' })
  expect((await beat(0, { x: -1234, z: 55 }))).toMatchObject({ rev: 2, members: [{ x: -1230, z: 60 }, { slot: 1 }] })
  const auth = { channel_name: initial.channel, socket_id: '123.45' }
  expect(JSON.parse((await json(200, 'POST', '/broadcasting/auth', auth, token(0))).channel_data).user_id).toBe(String(id(0)))
  expect((await json(200, 'GET', '/roam')).players).toBe(2)
  expect((await change(0, { car_id: 'u9' })).members[0].color).toBeNull()
  expect((await change(0, { accepts: false, time_of_day: 'rain' })).rev).toBe(4)
  expect((await change(0, { accepts: false })).rev).toBe(4)
  advance(3000)
  const again = await join(0, { car_id: 'e231', code: code.toLowerCase() })
  expect(again.members).toHaveLength(2)
  expect(again.members[0]).toMatchObject({ x: null, slot: 0, since_ms: initial.members[0].since_ms + 3000 })
  for (const car_id of ['f15j', 'su47', 'f15c']) {
    expect((await join(0, { car_id }, 422)).errors.car_id[0]).toBe('この乗り物では街を走れません')
    await change(1, { car_id }, 422)
  }
  await change(0, { color: 'red' }, 422)
  await join(1, { city: 'elsewhere' }, 422)
  await join(1, { code: 'unknown' }, 404)
  await leave(0)
  await json(403, 'POST', '/broadcasting/auth', auth, token(0))
  await beat(0, {}, 403)
  advance(11000)
  expect((await json(200, 'GET', '/roam')).players).toBe(1)
  await leave(1)
  await beat(0, {}, 404)
  expect(await db.roamWorld.count()).toBe(0)
})

test('late heartbeats keep the caller while silence removes others, empty or malformed scenes cannot block entry', async () => {
  const { beat, advance, ask, join, code } = await street(3)
  advance(60000)
  await beat(1)
  advance(31000)
  const seen = await beat(0)
  expect(seen.members).toHaveLength(2)
  expect(seen.rev).toBe(4)
  await ask(0, [1])
  await db.roamChallenge.updateMany({ data: { asked: '?' } })
  const next = await join(2)
  expect(next.code).not.toBe(code)
  expect(next.members).toHaveLength(1)
  await beat(0, {}, 404)
  expect((await join(0)).code).toBe(next.code)
  advance(92000)
  expect((await join(1)).members).toHaveLength(1)
  expect(await db.roamWorld.count()).toBe(1)
})

test('simultaneous arrivals fill one 24-seat street and keep a refused driver in the other one', async () => {
  const { players, guest, code, base, join, id, token, leave, beat, json } = await street(1)
  for (let i = 1; i <= 24; i++) players.push(await guest('D' + i, '192.0.2.' + (i + 1)))
  const results = await Promise.all(players.slice(1).map((_, i) => join(i + 1)))
  const other = results.findIndex(s => s.code !== code) + 1
  expect(other).toBeGreaterThan(0)
  const seats = (await beat(0)).members
  expect(seats).toHaveLength(24)
  expect(new Set(seats.map((s: { slot: number }) => s.slot)).size).toBe(24)
  await join(other, { code }, 409)
  const alt = results[other - 1].code
  expect((await join(other)).code).toBe(alt)
  const who = other === 1 ? 2 : 1
  await leave(who)
  const moved = await join(other, { code })
  expect(moved.me).toBe(id(other))
  await json(410, 'POST', '/roam/' + alt + '/beat', {}, token(other))
  expect((await json(200, 'POST', base + '/beat', {}, token(other))).members).toHaveLength(24)
  expect(await db.roamWorld.count()).toBe(1)
}, 30_000)

test('the floor of a time follows each vehicle', () => {
  expect(floorMs('u9', 1000)).toBeLessThan(floorMs('hayate', 1000))
  expect(floorMs('hayate', 1000)).toBe(Math.ceil(1000 * 3600 / (173 * 1.1)))
})

test('a blocked join fails with a retryable response and keeps the original seat', async () => {
  const { join } = await street(1)
  await db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('touge:join-street'))`
    expect((await join(0, {}, 503)).message).toContain('混み合っています')
  })
  expect(await db.roamMember.count()).toBe(1)
}, 15_000)

test('routes require bounded metre pairs, a consistent length, origin, ordered checkpoints and one lap', async () => {
  const { ask } = await street()
  const bad = {
    points: [null, 'x', [[0, 0]], Array.from({ length: 201 }, (_, i) => [i, 0]), [[0, 0], [1000, 0.1]],
      [[0, 0], [500], [1000, 0]], [[0, 0], ['1000', 0]], [[3500, 0], [4500, 0]], [[0, 3000], [0, 3600]]],
    length_m: [null, '1000', 900, 1100],
    start: [null, [0, 0], [100, 0, 0], [0, 0, 9], [0, 0, 'north'], [0, null, 0]],
    checkpoints: ['x', [0], [1000], [500, 400], [300.5], Array.from({ length: 25 }, (_, n) => n + 1)],
    laps: [0, 2, '1'],
  }
  for (const [field, values] of Object.entries(bad)) {
    for (const value of values) {
      expect((await ask(0, [1], { route: { ...route, [field]: value } }, 422)).errors['route.' + field]).toBeDefined()
    }
  }
  for (const [x, length_m] of [[0, 399], [-4000, 8001]]) {
    await ask(0, [1], { route: { start: [x, 0, 0], points: [[x, 0], [x + length_m, 0]], length_m } }, 422)
  }
  expect(await db.roamChallenge.count()).toBe(0)
  const points = Array.from({ length: 199 }, (_, i) => [i % 2 ? 40 : 0, i ? -4 * i : 0])
  const length_m = Math.round(198 * Math.hypot(40, 4))
  const scene = await ask(0, [1], { route: { start: [0, 0, 0], points, length_m: length_m + 100 } })
  expect(scene.challenges[0].route).toEqual({ start: [0, 0, 0], points, length_m, checkpoints: [], laps: 1 })
})

test('requests exclude unavailable drivers, expire once, and enforce refusal and withdrawal cooldowns', async () => {
  const { change, ask, answer, withdraw, advance, beat } = await street(4)
  await change(3, { accepts: false })
  await ask(0, [0], {}, 422)
  await ask(0, [1, 1], {}, 422)
  await ask(0, [1, 2, 3, 0], {}, 422)
  await ask(0, [1], { to: [999] }, 409)
  await ask(0, [3], {}, 409)
  await ask(0, [1])
  await ask(0, [2], {}, 409)
  await ask(2, [1], {}, 409)
  await ask(1, [2], {}, 409)
  await answer(2, true, 404)
  await withdraw(1, 1, 404)
  expect((await answer(1, false)).challenges[0].status).toBe('refused')
  advance(10000)
  expect((await ask(0, [1], {}, 409)).message).toContain('あと20秒')
  advance(21000)
  for (let id = 2; id <= 4; id++) {
    await ask(0, [1])
    expect((await withdraw(0, id)).challenges.at(-1).status).toBe('withdrawn')
    advance(1000)
  }
  expect((await ask(0, [1], {}, 409)).message).toContain('あと27秒')
  await ask(0, [2])
  advance(26000)
  await answer(2, true, 409, 5)
  const scene = await beat(0)
  expect(scene.challenges.at(-1).status).toBe('expired')
  expect(scene.battles).toHaveLength(0)
})

test('a course match opens one regular room, whose code only the host and accepting driver receive', async () => {
  const { ask, answer, beat, change, json, token, id, services } = await street(3)
  const shared: string[] = []
  services.relay.publish = (_channel, _event, data) => { shared.push(JSON.stringify(data, (_, v) => typeof v === 'bigint' ? Number(v) : v)) }
  await change(0, { car_id: 'supra', color: '#ff0000' })
  await ask(0, [1], { kind: 'course' }, 422)
  await ask(0, [1], { kind: 'course', track_id: 'missing' }, 422)
  await ask(0, [1], { kind: 'course', track_id: 'kirifuri-lakeside', time_of_day: 'dawn' })
  const result = await answer(1)
  expect(result.battles).toHaveLength(0)
  const code = result.challenges[0].room_code
  expect(code).toMatch(/^[A-Z2-9]{4}$/)
  expect(shared.join('')).not.toContain(code)
  expect((await beat(0)).challenges[0].room_code).toBe(code)
  expect((await beat(2)).challenges).toHaveLength(0)
  const room = await json(200, 'GET', '/rooms/' + code, undefined, token(0))
  expect(room).toMatchObject({
    host_id: id(0), track_id: 'kirifuri-lakeside', time_of_day: 'dawn', status: 'waiting',
    players: [{ car_id: 'supra', color: '#ff0000' }],
  })
  expect((await json(200, 'POST', '/rooms/' + code + '/join', { car_id: 'hayate' }, token(1))).players).toHaveLength(2)
  expect(await db.room.count()).toBe(1)
})

test('partial answers and the timeout create one race between just the accepting drivers', async () => {
  const { ask, answer, advance, beat, id, change, token, json, base } = await street(4)
  await ask(0, [1, 2, 3])
  expect((await answer(1)).challenges[0].status).toBe('open')
  await answer(1, false, 409)
  await answer(2, false)
  advance(26000)
  const views = await Promise.all([beat(0), beat(1)])
  const b = views[0].battles[0]
  expect(views[1].battles[0]).toEqual(b)
  expect(b.status).toBe('racing')
  expect(b.time_of_day).toBe('rain')
  expect(b.route).toEqual(route)
  expect(b.start_at_ms).toBe(views[0].server_time_ms + 9000)
  expect(b.ends_at_ms).toBe(b.start_at_ms + 260000)
  expect(b.racers.map((r: {id: number}) => r.id).sort()).toEqual([id(0), id(1)])
  expect(await db.roamBattle.count()).toBe(1)
  expect(views[0].challenges[0].battle_id).toBe(b.id)
  await change(0, { car_id: 'e5' }, 409)
  await change(1, { color: '#ffffff' }, 409)
  await ask(0, [2], {}, 409)
  await ask(2, [0], {}, 409)
  await json(404, 'POST', base + '/battles/1/retire', {}, token(3))
})

test('a sprint checks the clock and car, records only the first finish and counts results once', async () => {
  const { ask, answer, advance, finish, change, beat, json, token } = await street(3)
  await ask(0, [1])
  await answer(1)
  await finish(0, 60000, 422)
  advance(69000)
  await finish(0, 2000, 422)
  await finish(0, 63000, 422)
  const first = await finish(0, 60000)
  expect(first.battles[0].ends_at_ms).toBe(first.server_time_ms + 45000)
  await change(0, { car_id: 'e5' })
  await change(1, { car_id: 'e5' }, 409)
  await finish(0, 50000)
  const result = await finish(1, 57000)
  expect(result.battles[0].status).toBe('finished')
  expect(result.battles[0].racers.find((r: {name: string}) => r.name === 'A')).toMatchObject({
    place: 2, finish_ms: 60000, car_id: 'hayate',
  })
  expect(result.members[0].losses).toBe(1)
  expect(result.members[1].wins).toBe(1)
  await finish(1, 55000)
  expect((await json(200, 'GET', '/players/me', undefined, token(1))).battles).toEqual({ wins: 1, losses: 0 })
  expect((await beat(2)).battles).toHaveLength(0)
  advance(61000)
  expect((await beat(0)).battles).toHaveLength(0)
  advance(600000)
  await beat(0)
  expect(await db.roamBattle.count()).toBe(0)
  expect(await db.roamChallenge.count()).toBe(0)
})

test('a driver withdrawing before the green light voids a duel, no record for either', async () => {
  const { ask, answer, retire, beat } = await street()
  await ask(0, [1])
  await answer(1)
  await retire(1)
  const over = await beat(0)
  expect(over.battles[0].status).toBe('void')
  expect(over.battles[0].racers).toHaveLength(1)
  for (const seat of over.members) expect(seat).toMatchObject({ wins: 0, losses: 0 })
})

for (const action of ['retire', 'leave', 'rejoin', 'timeout']) {
  test('after the start the only remaining driver wins on ' + action, async () => {
    const { ask, answer, advance, retire, leave, join, beat, token, json } = await street()
    await ask(0, [1])
    await answer(1)
    advance(10000)
    if (action === 'retire') await retire(0)
    if (action === 'leave') await leave(0)
    if (action === 'rejoin') await join(0)
    if (action === 'timeout') advance(82000)
    expect((await beat(1)).battles[0].status).toBe('finished')
    expect((await json(200, 'GET', '/players/me', undefined, token(0))).battles.losses).toBe(1)
    expect((await json(200, 'GET', '/players/me', undefined, token(1))).battles.wins).toBe(1)
  })
}

test('tied first places win together, a retiring driver loses once', async () => {
  const { ask, answer, advance, retire, finish } = await street(3)
  await ask(0, [1, 2])
  await Promise.all([answer(1), answer(2)])
  advance(59000)
  await retire(2)
  await finish(0, 50000)
  const over = await finish(1, 50000)
  expect(over.members.map((m: {wins: number}) => m.wins)).toEqual([1, 1, 0])
  expect(over.members[2].losses).toBe(1)
  expect(over.battles[0].racers.filter((r: {place: number}) => r.place === 1)).toHaveLength(2)
})

test('no finishes by the deadline leaves a void result', async () => {
  const { ask, answer, advance, beat } = await street()
  await ask(0, [1])
  await answer(1)
  for (let n = 0; n < 4; n++) {
    advance(60000)
    expect((await beat(0)).battles[0].status).toBe('racing')
    await beat(1)
  }
  advance(30000)
  const over = await beat(0)
  expect(over.battles[0].status).toBe('void')
  expect(over.members.map((m: {losses: number}) => m.losses)).toEqual([0, 0])
})

test('the first finish shortens the deadline to at least 45 seconds or half the time', async () => {
  const { ask, answer, advance, beat, finish } = await street()
  await ask(0, [1])
  await answer(1)
  advance(70000)
  await beat(0)
  await beat(1)
  advance(59000)
  const first = await finish(1, 120000)
  expect(first.battles[0].ends_at_ms).toBe(first.server_time_ms + 60000)
  await beat(0)
  advance(61000)
  const over = await beat(0)
  expect(over.battles[0].status).toBe('finished')
  expect(over.members[1].wins).toBe(1)
  expect(over.members[0].losses).toBe(1)
})
