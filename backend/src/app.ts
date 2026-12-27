import { isIP } from 'node:net'
import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { game } from '../config/game'
import { openCars, openTracks, trackIds, version } from './catalog'
import { ApiError, type Env, send, type Services } from './http'
import { registerAuth } from './auth'
import { registerPlayers } from './players'
import { registerRuns } from './runs'
import { registerRooms } from './rooms'
import { registerRivals } from './rival'
import { registerDesk } from './desk'
import { registerRoam } from './roam'

export function createApp(services: Services) {
  const { db, config } = services
  const app = new Hono<Env>()
  const api = new Hono<Env>()

  app.onError((error, c) => {
    if (error instanceof ApiError) return send(c, { message: error.message, errors: error.errors }, error.status)
    // Avoid query strings, request bodies, credentials and database diagnostics in server logs.
    console.error('API error', c.req.method, error.name)
    return send(c, { message: 'Server error.' }, 500)
  })
  app.notFound(c => send(c, { message: 'Not found.' }, 404))
  app.use('*', async (c, next) => {
    c.set('started', performance.now())
    const forwarded = config.trustProxy && c.req.header('x-real-ip')
    c.set('ip', forwarded && isIP(forwarded) ? forwarded : c.env?.address || 'unknown')
    c.set('secure', c.req.url.startsWith('https:') ||
      (config.trustProxy && c.req.header('x-forwarded-proto')?.split(',')[0].trim().toLowerCase() === 'https'))
    c.header('Cache-Control', 'no-store')
    c.header('X-Content-Type-Options', 'nosniff')
    c.header('Referrer-Policy', 'no-referrer')
    await next()
  })
  app.use('*', bodyLimit({ maxSize: 3 * 1024 * 1024, onError: c => c.json({ message: 'Request too large.' }, 413) }))

  // Liveness remains independent of PostgreSQL so a short DB outage keeps races connected.
  app.get('/up', c => send(c, { status: 'ok' }))
  api.get('/health', async c => {
    try {
      await db.$queryRaw`SELECT 1`
      return send(c, { status: 'ok', database: 'ok', version })
    } catch {
      return send(c, { status: 'degraded', database: 'unavailable', version }, 503)
    }
  })
  api.get('/content', async c => {
    const { realtime, llm, auth, about, desk } = config
    const totals = await db.run.groupBy({ by: ['track_id'], where: { track_id: { in: trackIds } }, _count: true })
    const tracks = [...openTracks].map(([id, { name, name_en, sectors }]) => ({
      id, name, name_en, sectors, total_runs: totals.find(t => t.track_id === id)?._count ?? 0,
    }))
    const cars = [...openCars].map(([id, car]) => ({ id, ...car }))
    return send(c, {
      version, tracks, cars,
      realtime: { enabled: realtime.enabled, key: realtime.key, max_players: game.online.max_players },
      ai: { enabled: llm.enabled }, auth: { enabled: auth.enabled }, about,
      desk: { enabled: desk.enabled, ai: desk.enabled && llm.enabled && desk.models.length > 0 },
    })
  })
  registerAuth(api, services)
  registerPlayers(api, services)
  registerRuns(api, services)
  registerRooms(api, services)
  registerRoam(api, services)
  registerRivals(api, services)
  registerDesk(api, services)
  return app.route('/api', api)
}
