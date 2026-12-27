import { createHash } from 'node:crypto'
import { expect, test } from 'bun:test'
import { version } from '../src/catalog'
import { hash } from '../src/http'
import { asClient, harness, isolatedDatabase, memberHarness, profile, readCookie } from './support'

const db = await isolatedDatabase()
const save = '/players/me/save'

test('content lists the released tracks and vehicles, public switches and safe links', async () => {
  const env = { REALTIME_KEY: 'public', REALTIME_SECRET: 'hidden', ABOUT_LINKS: 'good|https://site.test/,bad|javascript:alert()' }
  const { json, call } = harness(db, env)
  expect(await json(200, 'GET', '/health')).toEqual({ status: 'ok', database: 'ok', version })
  const c = await json(200, 'GET', '/content')
  expect(c.version).toBe(version)
  expect(c.tracks.map((t: { id: string }) => t.id)).toEqual([
    'oboro-downhill', 'kirifuri-lakeside', 'tenrou-skyline', 'autobahn', 'edwards',
  ])
  expect(c.cars).toHaveLength(32)
  expect(c.realtime).toEqual({ enabled: true, key: 'public', max_players: 5 })
  expect(c.about.links).toEqual([{ label: 'good', url: 'https://site.test/' }])
  expect(JSON.stringify(c)).not.toContain(env.REALTIME_SECRET)
  expect(c.auth.enabled).toBeFalse()
  expect(await json(200, 'GET', '/auth/me')).toEqual({ enabled: false, member: null })
  expect((await call('GET', '/auth/login')).headers.get('location')).toBe('/?login=off')
  await json(404, 'GET', '/missing')
})

test('a guest uses a hashed one-day token, can rename and cannot use member endpoints', async () => {
  const { guest, json } = harness(db)
  const { token, id } = await guest(' 峠の走り屋 ')
  const stored = await db.player.findFirstOrThrow()
  expect(stored.token_hash).toBe(hash(token))
  expect(stored.token_expires_at!.getTime() - Date.now()).toBeGreaterThan(86_390_000)
  const me = await json(200, 'GET', '/players/me', undefined, token)
  expect(me).toEqual({ id, name: '峠の走り屋', member: false, battles: { wins: 0, losses: 0 }, bests: [], best_runs: [] })
  expect(await json(200, 'PATCH', '/players/me', { name: 'R-1 X.2' }, token)).toEqual({ id, name: 'R-1 X.2' })
  await json(401, 'GET', '/players/me', undefined, 'no')
  await json(403, 'GET', save, undefined, token)
  await json(403, 'POST', '/auth/claim', { token }, token)
  await db.player.updateMany({ data: { token_expires_at: new Date(0) } })
  await json(401, 'GET', '/players/me', undefined, token)
  await db.runtimeEntry.create({ data: { key: 'expired', expires_at: new Date(0) } })
  await guest()
  expect(await db.player.count()).toBe(1)
  expect(await db.runtimeEntry.count()).toBe(0)
})

test('validation and registration quotas are per address and independent of auth quotas', async () => {
  const { guest, json } = harness(db)
  for (const name of ['', '  ', 'a'.repeat(17), '<script>', 1]) {
    expect((await json(422, 'POST', '/players', { name })).errors.name).toBeDefined()
  }
  for (let i = 0; i < 5; i++) {
    await json(200, 'POST', '/auth/logout', undefined, asClient(''))
    await guest()
  }
  await json(429, 'POST', '/players', { name: 'Over' })
  await guest('Other', '192.0.2.2')
})

test('PKCE, callback address, cookies, limited exposure, one-time use and logout', async () => {
  const requests: Request[] = []
  const { call, json } = harness(db, profile, async (url, options) => {
    requests.push(new Request(url, options))
    return Response.json(url.endsWith('/token/') ? { access_token: 'test-access' } : { sub: 'abc', nickname: '峠' })
  })
  const begin = await call('GET', '/auth/login?return=/garage', undefined, { 'x-forwarded-proto': 'https' })
  const location = new URL(begin.headers.get('location')!)
  const q = location.searchParams
  expect(location.origin + location.pathname).toBe('https://id.test/application/o/authorize/')
  expect(q.get('response_type')).toBe('code')
  expect(q.get('redirect_uri')).toBe('https://game.test/api/auth/callback')
  expect(q.get('client_id')).toBe(profile.AUTHENTIK_CLIENT_ID)
  expect(q.get('scope')).toBe('openid profile')
  expect(q.get('code_challenge_method')).toBe('S256')
  expect(location.href).not.toContain(profile.AUTHENTIK_CLIENT_SECRET)
  const flow = readCookie(begin, 'touge_login')
  expect(flow).toBe('touge_login=' + q.get('state'))
  for (const flag of ['HttpOnly', 'Secure', 'SameSite=Lax', 'Path=/api/auth']) expect(begin.headers.get('set-cookie')).toContain(flag)
  const callback = '/auth/callback?code=sample&state=' + q.get('state')
  expect((await call('GET', callback)).headers.get('location')).toBe('/?login=failed')
  const done = await call('GET', callback, undefined, { cookie: flow })
  expect(done.headers.get('location')).toBe('/garage?login=ok')
  expect((await call('GET', callback, undefined, { cookie: flow })).headers.get('location')).toBe('/?login=failed')
  expect(requests).toHaveLength(2)
  const form = new URLSearchParams(await requests[0].text())
  expect(form.get('client_secret')).toBe(profile.AUTHENTIK_CLIENT_SECRET)
  expect(form.get('redirect_uri')).toBe(q.get('redirect_uri'))
  expect(createHash('sha256').update(form.get('code_verifier')!).digest('base64url')).toBe(q.get('code_challenge')!)
  expect(requests[1].headers.get('authorization')).toBe('Bearer test-access')
  const cookie = readCookie(done, 'touge_session')
  expect((await db.playerSession.findFirstOrThrow()).token_hash).toBe(hash(cookie.split('=')[1]))
  expect(await json(200, 'GET', '/auth/me', undefined, { cookie })).toEqual({ enabled: true, member: { id: 1, name: '峠' } })
  await json(401, 'PATCH', '/players/me', {}, { cookie })
  await json(403, 'PATCH', '/players/me', { name: 'X' }, asClient(cookie))
  await json(401, 'POST', '/auth/logout', undefined, { cookie })
  await json(200, 'POST', '/auth/logout', undefined, asClient(cookie))
  await json(401, 'GET', '/players/me', undefined, { cookie })
})

test('unsafe returns, refusals, failed provider, unknown subjects and expired states cannot log in', async () => {
  let calls = 0
  const { call } = harness(db, profile, async url => {
    calls++
    if (calls === 1) return Response.json({}, { status: 400 })
    return Response.json(url.endsWith('/token/') ? { access_token: 'ok' } : { name: 'no subject' })
  })
  for (const result of ['denied', 'failed', 'failed', 'expired']) {
    const begin = await call('GET', '/auth/login?return=%2F%2Felsewhere.test')
    const cookie = readCookie(begin, 'touge_login')
    const param = result === 'denied' ? 'error=access_denied' : 'code=test'
    if (result === 'expired') await db.runtimeEntry.updateMany({ data: { expires_at: new Date(0) } })
    const response = await call('GET', '/auth/callback?' + param + '&state=' + cookie.split('=')[1], undefined, { cookie })
    expect(response.headers.get('location')).toBe('/?login=' + (result === 'denied' ? 'denied' : 'failed'))
    expect(readCookie(response, 'touge_session')).toBe('')
  }
  expect(calls).toBe(3)
  expect(await db.player.count()).toBe(0)
})

test('a subject keeps its account across name changes and devices, sessions expire independently', async () => {
  const { info, login, json } = memberHarness(db)
  const a = await login()
  info.preferred_username = '<b>高嶺 遼@example.com, the one and only</b>'
  const b = await login()
  for (const headers of [a, b]) {
    const me = await json(200, 'GET', '/players/me', undefined, headers)
    expect(me.id).toBe(1)
    expect(me.name).toBe('b高嶺 遼example.com')
    expect(me.member).toBeTrue()
    expect(me.oidc_sub).toBeUndefined()
  }
  info.sub = 'other'
  await login()
  expect(await db.player.count()).toBe(2)
  await db.playerSession.updateMany({ where: { token_hash: hash(a.cookie.split('=')[1]) }, data: { expires_at: new Date(0) } })
  expect((await json(200, 'GET', '/auth/me', undefined, a)).member).toBeNull()
  await json(401, 'GET', '/players/me', undefined, a)
  await json(200, 'GET', '/players/me', undefined, b)
})

test('a stale save cannot overwrite another device, unrecognized fields stay and sizes count bytes', async () => {
  const { login, json, call } = memberHarness(db)
  const a = await login(), b = await login()
  expect(await json(200, 'GET', save, undefined, a)).toEqual({ rev: 0, save: null })
  await json(401, 'PUT', save, { rev: 0, save: { a: 1 } }, { cookie: a.cookie })
  const found = { shinjuku: ['tocho', 'gyoen'] }
  expect(await json(200, 'PUT', save, { rev: 0, save: { favourites: ['hayate'], found } }, a)).toEqual({ rev: 1 })
  const results = await Promise.all([a, b].map((headers, i) =>
    call('PUT', save, { rev: 1, save: { favourites: [i ? 'supra' : 'r34'] } }, headers)))
  expect(results.map(r => r.status).sort()).toEqual([200, 409])
  const actual = await json(200, 'GET', save, undefined, b)
  expect(actual).toEqual({ rev: 2, save: { favourites: [results[0].ok ? 'r34' : 'supra'], found } })
  expect(await results.find(r => !r.ok)!.json()).toEqual(actual)
  await json(413, 'PUT', save, { rev: 2, save: { blob: '山'.repeat(22000) } }, b)
  await json(422, 'PUT', save, { rev: 2, save: 'invalid' }, a)
  expect(await json(200, 'GET', save, undefined, a)).toEqual(actual)
})

test('a legacy token only transfers records, concurrent claims move each run and victory once', async () => {
  const { login, json } = memberHarness(db)
  const token = 'test-legacy-token'
  await db.player.create({ data: {
    name: '旧', token_hash: hash(token), battle_wins: 3, battle_losses: 1,
    runs: { create: { track_id: 'oboro-downhill', car_id: 's15', time_ms: 140000, sector_ms: [], mode: 'time_attack' } },
  } })
  await json(401, 'GET', '/players/me', undefined, token)
  const headers = await login()
  const results = await Promise.all([1, 2].map(() => json(200, 'POST', '/auth/claim', { token }, headers)))
  expect(results.map(r => r.claimed).sort()).toEqual([0, 1])
  const me = await json(200, 'GET', '/players/me', undefined, headers)
  expect(me.battles).toEqual({ wins: 3, losses: 1 })
  expect(me.best_runs[0].time_ms).toBe(140000)
  expect(me.bests[0].runs).toBe(1)
  expect(await db.player.count()).toBe(1)
})
