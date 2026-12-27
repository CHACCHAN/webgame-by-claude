import { createApp } from './app'
import { settings } from './config'
import { database } from './database'
import type { Services } from './http'
import { Relay } from './realtime'

export function serve(services: Services, hostname: string, port: number) {
  const app = createApp(services)
  const { relay } = services
  return Bun.serve({
    hostname, port, development: false,
    maxRequestBodySize: 3 * 1024 * 1024,
    idleTimeout: 60,
    websocket: relay.websocket,
    fetch(req, server) {
      if (req.headers.get('upgrade')?.toLowerCase() === 'websocket') {
        if (relay.enabled && new URL(req.url).pathname === relay.path &&
            server.upgrade(req, { data: relay.connect() })) return
        return new Response('Unknown socket endpoint.', { status: 404 })
      }
      return app.fetch(req, { address: server.requestIP(req)?.address })
    },
  })
}

if (import.meta.main) {
  const db = database()
  const config = settings()
  const relay = new Relay(config.realtime)
  const server = serve({ db, config, relay, request: fetch }, process.env.HOST || '127.0.0.1', Number(process.env.PORT || 8000))
  console.info('Game API listening on port', server.port)
  const stop = async () => {
    await server.stop(true)
    await db.$disconnect()
    // Bun --watch keeps the event loop alive even after HTTP and the database have closed.
    process.exit(0)
  }
  process.once('SIGINT', stop)
  process.once('SIGTERM', stop)
}
