import { createHash, randomBytes, timingSafeEqual } from 'node:crypto'
import { getCookie, setCookie } from 'hono/cookie'
import { cut, type Config } from './config'
import { type Api, type Ctx, type Middleware, type Services, fail, hash, limit, publicPlayer, send } from './http'
import type { Database } from './database'

const loginCookie = 'touge_login'
const sessionCookie = 'touge_session'
const clientHeader = 'X-Touge-Client'
const loginSeconds = 600
const unauthenticated = 'Unauthenticated player.'

export function session(c: Ctx, db: Database) {
  const token = getCookie(c, sessionCookie)
  if (!token) return null
  return db.playerSession.findFirst({
    where: { token_hash: hash(token), expires_at: { gt: new Date() }, player: { oidc_sub: { not: null } } },
    include: { player: true },
  })
}

function cookie(c: Ctx, name: string, value: string, maxAge: number) {
  setCookie(c, name, value, {
    path: name === loginCookie ? '/api/auth' : '/', httpOnly: true,
    sameSite: 'Lax', secure: c.var.secure, maxAge,
  })
}

/** A bearer token is always a guest, even when the browser also has a member cookie.
 * A pass from before member accounts can transfer records but cannot sign in. */
export function authenticated({ db, config }: Services): Middleware {
  return async (c, next) => {
    const bearer = c.req.header('authorization')
    const token = bearer?.match(/^Bearer ([^\s]{1,128})$/i)?.[1]
    const safe = ['GET', 'HEAD'].includes(c.req.method)
    if (bearer && !token) fail(401, unauthenticated)
    const player = token
      ? await db.player.findFirst({
          where: { is_bot: false, oidc_sub: null, token_hash: hash(token), token_expires_at: { gt: new Date() } },
        })
      : config.auth.enabled && (safe || c.req.header(clientHeader)) && (await session(c, db))?.player
    if (!player) fail(401, unauthenticated)
    c.set('player', player)
    await next()
  }
}

interface Flow { path: string, verifier: string, redirect: string }

async function identity({ config: { auth }, request }: Services, code: string, flow: Flow) {
  const prefix = auth.base + '/application/o/'
  try {
    const token = await request(prefix + 'token/', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json' },
      body: new URLSearchParams({
        grant_type: 'authorization_code', code, redirect_uri: flow.redirect, code_verifier: flow.verifier,
        client_id: auth.client, client_secret: auth.secret,
      }),
    })
    if (!token.ok) return
    const { access_token } = await token.json() as Record<string, unknown>
    if (typeof access_token !== 'string' || !access_token) return
    const info = await request(prefix + 'userinfo/', {
      redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { Accept: 'application/json', Authorization: 'Bearer ' + access_token },
    })
    if (!info.ok) return
    const { sub, preferred_username, nickname, name } = await info.json() as Record<string, unknown>
    if (typeof sub !== 'string' || !sub || Buffer.byteLength(sub) > 191) return
    const label = [preferred_username, nickname, name].find((v): v is string => typeof v === 'string' && !!v.trim())
    const cleaned = (label ?? '').replace(/[^\p{L}\p{N} _.-]+/gu, '').trim()
    return { oidc_sub: sub, name: cut(cleaned, 16) || 'MEMBER' }
  } catch {
    // Never log provider URLs, codes, subjects or token responses.
    return
  }
}

function redirectUri(c: Ctx, auth: Config['auth']) {
  if (auth.redirect) return auth.redirect
  const host = c.req.header('host') || new URL(c.req.url).host
  if (!/^(?:[a-z0-9.-]+|\[[0-9a-f:]+\])(?::\d{1,5})?$/i.test(host)) fail(400, 'Invalid host.')
  return (c.var.secure ? 'https://' : 'http://') + host + '/api/auth/callback'
}

export function registerAuth(api: Api, services: Services) {
  const { db, config: { auth } } = services
  const throttle = limit('auth', 30)
  const end = () => new Date(Date.now() + auth.seconds * 1000)

  api.get('/auth/login', throttle, async c => {
    const target = c.req.query('return') || '/'
    const path = /^\/(?!\/)[a-zA-Z0-9._~/-]*$/.test(target) ? target : '/'
    if (!auth.enabled) return c.redirect(path + '?login=off')
    const state = randomBytes(30).toString('base64url')
    const verifier = randomBytes(48).toString('base64url')
    const redirect = redirectUri(c, auth)
    await db.runtimeEntry.create({ data: {
      key: 'login:' + hash(state), payload: { path, verifier, redirect },
      expires_at: new Date(Date.now() + loginSeconds * 1000),
    } })
    const query = new URLSearchParams({
      response_type: 'code', client_id: auth.client, redirect_uri: redirect, scope: 'openid profile', state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256',
    })
    cookie(c, loginCookie, state, loginSeconds)
    return c.redirect(auth.base + '/application/o/authorize/?' + query)
  })

  api.get('/auth/callback', throttle, async c => {
    const { code, state, error } = c.req.query()
    const browser = getCookie(c, loginCookie) ?? ''
    cookie(c, loginCookie, '', 0)
    if (!auth.enabled || !state || !/^[\w-]{40}$/.test(state) || Buffer.byteLength(browser) !== 40 ||
        !timingSafeEqual(Buffer.from(state), Buffer.from(browser))) return c.redirect('/?login=failed')
    // Consume exactly once, including refusals and concurrent callbacks.
    const [row] = await db.$queryRaw<{ payload: Flow }[]>`
      DELETE FROM runtime_entries WHERE key = ${'login:' + hash(state)} AND expires_at > NOW()
      RETURNING payload`
    if (!row) return c.redirect('/?login=failed')
    const back = row.payload.path + '?login='
    if (error || !code) return c.redirect(back + (error === 'access_denied' ? 'denied' : 'failed'))
    const member = await identity(services, code, row.payload)
    if (!member) return c.redirect(back + 'failed')
    const token = randomBytes(48).toString('base64url')
    await db.$transaction(async tx => {
      const player = await tx.player.upsert({
        where: { oidc_sub: member.oidc_sub }, create: { ...member, created_at: new Date() },
        update: { name: member.name },
      })
      await tx.playerSession.deleteMany({ where: { expires_at: { lt: new Date() } } })
      await tx.playerSession.create({ data: {
        player_id: player.id, token_hash: hash(token), expires_at: end(), created_at: new Date(),
      } })
    })
    cookie(c, sessionCookie, token, auth.seconds)
    return c.redirect(back + 'ok')
  })

  api.get('/auth/me', async c => {
    const current = auth.enabled && await session(c, db)
    if (current) {
      const renewed = await db.playerSession.updateMany({
        where: { id: current.id }, data: { expires_at: end() },
      })
      if (renewed.count) {
        cookie(c, sessionCookie, getCookie(c, sessionCookie)!, auth.seconds)
        return send(c, { enabled: true, member: publicPlayer(current.player) })
      }
    }
    return send(c, { enabled: auth.enabled, member: null })
  })
  api.post('/auth/logout', throttle, async c => {
    if (!c.req.header(clientHeader)) fail(401, unauthenticated)
    const token = getCookie(c, sessionCookie)
    if (token) await db.playerSession.deleteMany({ where: { token_hash: hash(token) } })
    cookie(c, sessionCookie, '', 0)
    return send(c, { member: null })
  })
}
