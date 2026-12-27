import { expect, test } from 'bun:test'
import { harness, isolatedDatabase } from './support'

const db = await isolatedDatabase()
const choice = { car_id: 's15', color: '#AABBcc' }
const settings = { ...choice, track_id: 'kirifuri-lakeside' }
const ready = { loaded: true, ready: true }
const paint = '#aabbcc'

async function room() {
  const h = harness(db)
  const a = await h.guest('A'), b = await h.guest('B'), c = await h.guest('C')
  const initial = await h.json(201, 'POST', '/rooms', settings, a.token)
  const path = '/rooms/' + initial.code
  const post = (status: number, action: string, token: string, data?: unknown) =>
    h.json(status, 'POST', path + '/' + action, data, token)
  const patch = (status: number, token: string, data: unknown, suffix = '/me') =>
    h.json(status, 'PATCH', path + suffix, data, token)
  return { ...h, a, b, c, path, initial, post, patch }
}

test('concurrent joins respect the five seats and a failed transfer leaves the old room intact', async () => {
  const { guest, json, call, a, b, c, path, initial, post } = await room()
  expect(initial.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ2-9]{4}$/)
  expect(initial).toMatchObject({ host_id: a.id, status: 'waiting', time_of_day: 'night', max_players: 5, race_no: 0 })
  expect(initial.players[0]).toMatchObject({ slot: 0, id: a.id, color: paint, loaded: false, ready: false })
  const drivers = [b, c, await guest('D'), await guest('E'), await guest('F')]
  const result = await Promise.all(drivers.map(p => call('POST', path + '/join', choice, p.token)))
  expect(result.map(r => r.status).sort()).toEqual([200, 200, 200, 200, 409])
  const refused = drivers[result.findIndex(r => r.status === 409)]
  const previous = await json(201, 'POST', '/rooms', settings, refused.token)
  expect((await post(409, 'join', refused.token, choice)).message).toBe('このルームは満員です（最大5人）')
  expect((await json(200, 'GET', '/rooms/' + previous.code, undefined, refused.token)).host_id).toBe(refused.id)
  const full = await json(200, 'GET', path.toLowerCase(), undefined, a.token)
  expect(full.players.map((s: {slot: number}) => s.slot)).toEqual([0, 1, 2, 3, 4])
  const exiting = drivers.find(p => p.id === full.players[2].id)!
  await post(200, 'leave', exiting.token)
  const joined = await post(200, 'join', refused.token, choice)
  expect(joined.players[2].id).toBe(refused.id)
  await json(404, 'GET', '/rooms/' + previous.code, undefined, refused.token)
})

test('load before ready, host starts once, duplicate finishes do not overwrite, then rematch', async () => {
  const { a, b, c, post, patch } = await room()
  await post(409, 'start', a.token)
  await post(200, 'join', b.token, choice)
  await post(403, 'start', b.token)
  await post(403, 'start', c.token)
  await patch(409, b.token, { ready: true })
  await patch(200, a.token, { loaded: true })
  expect((await post(409, 'start', a.token)).message).toBe('B がコースを読み込んでいます')
  await patch(200, b.token, { loaded: true })
  expect((await post(409, 'start', a.token)).message).toContain('あと1人')
  await patch(200, b.token, { ready: true })
  const race = await post(200, 'start', a.token)
  expect(race.race_no).toBe(1)
  expect(race.status).toBe('racing')
  expect(race.players[1].ready).toBeFalse()
  expect(race.start_at_ms - race.server_time_ms).toBeGreaterThan(4500)
  await post(409, 'start', a.token)
  await post(409, 'join', c.token, choice)
  await patch(409, b.token, { ready: true })
  await patch(409, b.token, { car_id: 'r34' })
  await patch(409, a.token, { time_of_day: 'rain' }, '')
  await post(409, 'kick', a.token, { player_id: b.id })
  await post(409, 'finish', a.token, { race_no: 0, time_ms: 90000 })
  await post(422, 'finish', a.token, { race_no: 1, time_ms: 1 })
  await post(200, 'finish', a.token, { race_no: 1, time_ms: 99000 })
  const second = await post(200, 'finish', a.token, { race_no: 1, time_ms: 85000 })
  expect(second.players[0].finish_ms).toBe(99000)
  expect((await post(200, 'finish', b.token, { race_no: 1, time_ms: 100000 })).status).toBe('finished')
  await post(403, 'rematch', b.token)
  const next = await post(200, 'rematch', a.token, { track_id: 'edwards', time_of_day: 'rain' })
  expect(next).toMatchObject({ track_id: 'edwards', time_of_day: 'rain', status: 'waiting', race_no: 1, start_at_ms: null })
  expect(next.players[1]).toMatchObject({ loaded: false, ready: false, finish_ms: null })
  await patch(200, a.token, { loaded: true })
  await patch(200, b.token, ready)
  expect((await post(200, 'start', a.token)).race_no).toBe(2)
  await post(409, 'finish', b.token, { race_no: 1, time_ms: 100000 })
  await post(200, 'finish', b.token, { race_no: 2, time_ms: 100000 })
})

test('host departure and the next player leaving together elect the remaining seat, last one closes', async () => {
  const { a, b, c, path, json, post } = await room()
  for (const player of [b, c]) await post(200, 'join', player.token, choice)
  await Promise.all([a, b].map(p => post(200, 'leave', p.token)))
  const state = await json(200, 'GET', path, undefined, c.token)
  expect(state.host_id).toBe(c.id)
  expect(state.players).toHaveLength(1)
  await post(200, 'leave', c.token)
  await json(404, 'GET', path, undefined, c.token)
})

test('paint follows a vehicle, course and weather change the right flags and ignore stale loads', async () => {
  const { a, b, post, patch } = await room()
  await post(200, 'join', b.token, choice)
  await patch(200, a.token, { loaded: true })
  await patch(200, b.token, ready)
  await patch(422, b.token, { color: 'red' })
  await patch(422, b.token, {})
  await patch(422, a.token, { track_id: 'missing' }, '')
  await patch(422, a.token, { time_of_day: 'snow' }, '')
  await patch(403, b.token, { time_of_day: 'rain' }, '')
  const color = await patch(200, b.token, { color: '#F0aa32' })
  expect(color.players[1]).toMatchObject({ loaded: true, ready: true, color: '#f0aa32' })
  expect((await patch(200, b.token, { car_id: 'supra' })).players[1]).toMatchObject({ ready: false, loaded: true, color: null })
  await patch(200, b.token, { ready: true })
  const unchanged = await patch(200, a.token, { time_of_day: 'night' }, '')
  expect(unchanged.players[1].ready).toBeTrue()
  const rain = await patch(200, a.token, { time_of_day: 'rain' }, '')
  expect(rain.players[1]).toMatchObject({ loaded: true, ready: false })
  expect(rain.time_of_day).toBe('rain')
  const course = await patch(200, a.token, { track_id: 'tenrou-skyline' }, '')
  expect(course.players[0].loaded).toBeFalse()
  expect(course.players[1].loaded).toBeFalse()
  expect((await patch(200, b.token, { loaded: true, track_id: settings.track_id })).players[1].loaded).toBeFalse()
  await patch(200, b.token, ready)
  const rejoined = await post(200, 'join', b.token, choice)
  expect(rejoined.players[1]).toMatchObject({ car_id: 'supra', ready: false, loaded: false })
})

test('a course change replaces an unoffered fighter and removes its paint, even during join', async () => {
  const { a, b, c, post, patch, json } = await room()
  const jet = { ...choice, car_id: 'f15j' }
  await json(422, 'POST', '/rooms', { ...settings, ...jet }, c.token)
  expect((await post(200, 'join', b.token, jet)).players[1]).toMatchObject({ car_id: 'hayate', color: null })
  await patch(422, b.token, jet)
  await patch(200, a.token, { track_id: 'edwards' }, '')
  await patch(200, b.token, { ...jet, ...ready })
  await Promise.all([
    patch(200, a.token, { track_id: 'autobahn' }, ''),
    post(200, 'join', c.token, jet),
  ])
  const result = await patch(200, a.token, { loaded: true })
  for (const seat of result.players.slice(1)) expect(seat).toMatchObject({ car_id: 'hayate', color: null, loaded: false, ready: false })
  await patch(200, a.token, { track_id: 'edwards' }, '')
  await patch(200, b.token, jet)
  const state = await post(200, 'rematch', a.token, { track_id: 'oboro-downhill' })
  expect(state.players[1].car_id).toBe('hayate')
})

test('only the host can remove another seat and a departing racer cannot block results', async () => {
  const { a, b, c, post, patch, json, path } = await room()
  for (const p of [b, c]) await post(200, 'join', p.token, choice)
  await post(403, 'kick', c.token, { player_id: b.id })
  await post(404, 'kick', a.token, { player_id: a.id })
  expect((await post(200, 'kick', a.token, { player_id: b.id })).players).toHaveLength(2)
  await patch(403, b.token, ready)
  await patch(200, a.token, { loaded: true })
  await patch(200, c.token, ready)
  await post(200, 'start', a.token)
  await post(200, 'finish', c.token, { race_no: 1, time_ms: 120000 })
  await post(200, 'leave', a.token)
  expect(await json(200, 'GET', path, undefined, c.token)).toMatchObject({ status: 'finished', host_id: c.id })
})

test('five drivers wait for all four non-host seats and reset together on a rematch', async () => {
  const { guest, a, b, c, post, patch } = await room()
  const guests = [b, c, await guest('D'), await guest('E')]
  await patch(200, a.token, { loaded: true })
  for (const g of guests) {
    await post(200, 'join', g.token, choice)
    await patch(200, g.token, { loaded: true })
  }
  for (const [i, g] of guests.entries()) {
    expect((await post(409, 'start', a.token)).message).toContain('あと' + (4 - i) + '人')
    await patch(200, g.token, { ready: true })
  }
  await post(200, 'start', a.token)
  const finished = await Promise.all([a, ...guests].map((g, i) =>
    post(200, 'finish', g.token, { race_no: 1, time_ms: 120000 + i })))
  expect(finished.filter(r => r.status === 'finished')).toHaveLength(1)
  const reset = await post(200, 'rematch', a.token)
  for (const p of reset.players) expect(p).toMatchObject({ loaded: true, ready: false, finish_ms: null })
})

test('a stale offline guest is pruned without dropping the host, and idle rooms expire on creation', async () => {
  const { guest, json } = harness(db, { REALTIME_KEY: 'public', REALTIME_SECRET: 'private' })
  const a = await guest('A'), b = await guest('B')
  const { code } = await json(201, 'POST', '/rooms', settings, a.token)
  const path = '/rooms/' + code
  await json(200, 'POST', path + '/join', choice, b.token)
  await db.roomPlayer.updateMany({ data: { updated_at: new Date(0) } })
  await json(409, 'POST', path + '/start', undefined, a.token)
  expect((await json(200, 'GET', path, undefined, a.token)).players).toHaveLength(1)
  await db.room.updateMany({ data: { updated_at: new Date(0) } })
  await json(201, 'POST', '/rooms', settings, b.token)
  await json(404, 'GET', path, undefined, a.token)
})

test('the room quota is shared by the endpoints of a player, not by everyone on one network', async () => {
  const { guest, call } = harness(db)
  for (let i = 0; i < 5; i++) {
    const { token } = await guest()
    for (let n = 0; n < 240; n++) expect((await call('GET', '/rooms/ZZZZ', undefined, token)).status).toBe(404)
    expect((await call('POST', '/rooms', settings, token)).status).toBe(429)
  }
  expect((await call('GET', '/rooms/ZZZZ', undefined, (await guest()).token)).status).toBe(429)
}, 60_000)
