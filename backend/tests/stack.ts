// Temporary game server for browser tests and the multi-player driving tools.
// Use one origin by default. The reconnection test can interrupt either listener independently.
import { mkdtemp, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { settings } from '../src/config'
import { Relay } from '../src/realtime'
import { seed } from '../src/seed'
import { serve } from '../src/server'
import { testDatabase } from './database'

const { db, dispose } = await testDatabase()
const dir = await mkdtemp(join(tmpdir(), 'touge-desk-'))
const config = settings({
  REALTIME_KEY: process.env.TEST_KEY || crypto.randomUUID(),
  REALTIME_SECRET: crypto.randomUUID(),
  DESK_REPORT_DIR: dir,
  DESK_REPORTS_PER_HOUR: '100',
  TRUST_PROXY: 'true',
})
const relay = new Relay(config.realtime)
const ports = { api: Number(process.env.TEST_API_PORT || 8011), ws: Number(process.env.TEST_WS_PORT || 0) }
type Listener = keyof typeof ports
const servers = new Map<Listener, ReturnType<typeof serve>>()

function start(which: Listener) {
  if (!ports[which] || servers.has(which)) return
  const request = async (): Promise<Response> => { throw Error('Unexpected outbound request') }
  servers.set(which, serve({ db, config, relay, request }, '127.0.0.1', ports[which]))
}
async function stop(which: Listener) {
  await servers.get(which)?.stop(true)
  servers.delete(which)
}

let closing = false
async function shutdown(code: number) {
  if (closing) return
  closing = true
  try {
    await Promise.all([stop('api'), stop('ws')])
    await dispose()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  process.exit(code)
}
process.once('SIGTERM', () => void shutdown(0))
process.once('SIGINT', () => void shutdown(130))
process.once('disconnect', () => void shutdown(0))
process.on('message', async (msg: unknown) => {
  if (msg === 'stop-api' || msg === 'stop-ws') await stop(msg === 'stop-api' ? 'api' : 'ws')
  if (msg === 'start-api' || msg === 'start-ws') start(msg === 'start-api' ? 'api' : 'ws')
})
try {
  await seed(db)
  start('api')
  start('ws')
  console.info('Local test server ready.')
} catch {
  console.error('Test server startup failed.')
  await shutdown(1)
}
