import { createApp } from '../src/app'
import { expect, test } from 'bun:test'
import { gunzipSync } from 'node:zlib'
import { openCars, openTracks } from '../src/catalog'
import { seed } from '../src/seed'
import { harness, isolatedDatabase, memberHarness } from './support'

const db = await isolatedDatabase()
const track_id = 'oboro-downhill'
const board = '/tracks/' + track_id + '/leaderboard'
const ghost = { format: 1, interval_ms: 50, frame_count: 2400, data: btoa('frames') }
const lap = (time_ms: number, extra = {}) => ({
  track_id, car_id: 'hayate', mode: 'time_attack', time_ms,
  sector_ms: [1, 2, 3, 4].map(i => Math.floor(i * time_ms / 4)), ...extra,
})

test('liveness and readiness report different failures when the database is unavailable', async () => {
  const { app, services } = harness(db)
  const healthy = await app.request('http://game.test/api/health')
  expect(await healthy.json()).toMatchObject({ status: 'ok', database: 'ok' })
  // A separate app holds an unreachable adapter, leaving this suite's connection alone.
  const offline = createApp({ ...services, db: { $queryRaw: async () => { throw Error('unavailable') } } as unknown as typeof db })
  expect((await offline.request('http://game.test/up')).status).toBe(200)
  const unavailable = await offline.request('http://game.test/api/health')
  expect(unavailable.status).toBe(503)
  expect(await unavailable.json()).toMatchObject({ status: 'degraded', database: 'unavailable' })
})

test('records, ghost payload, profile and rank reflect only the first fastest time per player', async () => {
  const { guest, json } = harness(db)
  const a = await guest('A'), b = await guest('B')
  const first = await json(201, 'POST', '/runs', lap(120000, { ghost }), a.token)
  expect(first).toMatchObject({ rank: 1, previous_best_ms: null, is_personal_best: true, total_players: 1 })
  expect(await json(200, 'GET', '/runs/' + first.run_id + '/ghost')).toEqual({
    ...ghost, player_name: 'A', track_id, run_id: first.run_id, car_id: 'hayate',
    time_ms: 120000, sector_ms: [30000, 60000, 90000, 120000],
  })
  const slower = await json(201, 'POST', '/runs', lap(130000, { car_id: 'e5' }), b.token)
  expect(slower).toMatchObject({ rank: 2, total_players: 2 })
  await json(404, 'GET', '/runs/' + slower.run_id + '/ghost')
  expect(await json(201, 'POST', '/runs', lap(130000), a.token)).toMatchObject({
    rank: 1, previous_best_ms: 120000, is_personal_best: false,
  })
  const tie = await json(201, 'POST', '/runs', lap(120000), b.token)
  expect(tie).toMatchObject({ rank: 1, is_personal_best: true, previous_best_ms: 130000 })
  const { entries } = await json(200, 'GET', board)
  expect(entries).toHaveLength(2)
  expect(entries[0]).toMatchObject({ rank: 1, player_name: 'A', has_ghost: true, is_member: false })
  expect(entries[1]).toMatchObject({ rank: 2, player_name: 'B', has_ghost: false })
  expect((await json(200, 'GET', board + '?car_id=e5')).entries[0].run_id).toBe(slower.run_id)
  expect((await json(200, 'GET', board + '?limit=1')).entries).toHaveLength(1)
  expect((await json(200, 'GET', '/players/me', undefined, a.token)).best_runs[0].has_ghost).toBeTrue()
  expect((await json(200, 'GET', '/content')).tracks[0].total_runs).toBe(4)
})

test('auth, sector sequence, sample counts, format, ranges, modes and vehicle restrictions', async () => {
  const { guest, json } = harness(db)
  const { token } = await guest()
  await json(401, 'POST', '/runs', lap(120000))
  const bad = [{ car_id: 'f15j' }, { car_id: 'missing' }, { mode: 'other' }, { track_id: 'missing' },
    { sector_ms: [1, 1, 2, 120000] }, { sector_ms: [1, 2, 3] }, { sector_ms: [1, 2, 3, 4] },
    { ghost: { ...ghost, data: '!' } }, { ghost: { ...ghost, format: 101 } },
    { ghost: { ...ghost, frame_count: 100 } }, { ghost: { ...ghost, interval_ms: 10 } }]
  for (const fields of bad) await json(422, 'POST', '/runs', lap(120000, fields), token)
  for (const [track_id, track] of openTracks) {
    await json(422, 'POST', '/runs', lap(track.min_time_ms - 1, { track_id }), token)
    await json(201, 'POST', '/runs', lap(track.min_time_ms, { track_id, car_id: track_id === 'edwards' ? 'su47' : 'roach' }), token)
  }
  await json(201, 'POST', '/runs', lap(145000, { car_id: 'type10' }), token)
  expect(await db.run.count()).toBe(6)
  await json(404, 'GET', '/tracks/no/leaderboard')
  await json(422, 'GET', board + '?car_id=f15j')
  for (const limit of ['0', '101', 'string']) await json(422, 'GET', board + '?limit=' + limit)
  for (const id of ['0', '999', '-1', 'bad', '99999999999999999999']) await json(404, 'GET', '/runs/' + id + '/ghost')
})

test('retired cars stay stored and are omitted from lists, profile and recordings', async () => {
  const { json, login } = memberHarness(db)
  const auth = await login()
  const { run_id } = await json(201, 'POST', '/runs', lap(120000, { car_id: 'roach', ghost }), auth)
  expect((await json(200, 'GET', board)).entries[0].is_member).toBeTrue()
  const car = openCars.get('roach')!
  openCars.delete('roach')
  try {
    expect((await json(200, 'GET', board)).entries).toHaveLength(0)
    const me = await json(200, 'GET', '/players/me', undefined, auth)
    expect(me.bests).toHaveLength(0)
    expect(me.best_runs).toHaveLength(0)
    await json(404, 'GET', '/runs/' + run_id + '/ghost')
    expect(await db.run.count()).toBe(1)
  } finally {
    openCars.set('roach', car)
  }
})

test('simultaneous submissions do not both claim the first record', async () => {
  const { guest, json } = harness(db)
  const { token } = await guest()
  const laps = await Promise.all([1, 2].map(() => json(201, 'POST', '/runs', lap(120000), token)))
  expect(laps.filter(r => r.is_personal_best)).toHaveLength(1)
  expect(laps.filter(r => r.previous_best_ms === 120000)).toHaveLength(1)
})

test('house records seed idempotently, replace old times and contain decodable recordings', async () => {
  const { json } = harness(db)
  const n = await seed(db)
  expect(n).toBeGreaterThan(3)
  expect(await seed(db)).toBe(0)
  expect(await db.ghost.count()).toBe(n)
  const best = (await json(200, 'GET', board)).entries[0]
  expect(best.is_bot).toBeTrue()
  const replay = await json(200, 'GET', '/runs/' + best.run_id + '/ghost')
  expect(replay.format).toBe(1)
  expect(Math.abs(replay.frame_count - best.time_ms / 50)).toBeLessThan(5)
  expect(gunzipSync(Buffer.from(replay.data, 'base64')).byteLength).toBeGreaterThan(0)
  await db.run.update({ where: { id: best.run_id }, data: { time_ms: 1 } })
  expect(await seed(db)).toBe(1)
  expect(await db.run.count()).toBe(n)
  expect(await db.ghost.count()).toBe(n)
  expect((await json(200, 'GET', board)).entries[0].time_ms).toBe(best.time_ms)
})
