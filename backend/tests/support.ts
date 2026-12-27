import { Relay } from '../src/realtime'
import { afterAll, beforeEach, expect } from 'bun:test'
import { readdir } from 'node:fs/promises'
import { Client } from 'pg'
import { createApp } from '../src/app'
import { settings } from '../src/config'
import { database, type Database } from '../src/database'
import { databaseUrl } from '../src/database-url'
import type { Services } from '../src/http'

/** Each file gets a completely new database. No test fixture touches the configured game database. */
export async function isolatedDatabase() {
  if (!['local', 'testing'].includes(process.env.APP_ENV ?? '')) throw Error('Use the development or test stack.')
  const name = 'touge_test_' + crypto.randomUUID().replaceAll('-', '')
  const url = new URL(databaseUrl())
  url.pathname = '/postgres'
  const admin = new Client({ connectionString: url.href })
  await admin.connect()
  await admin.query('CREATE DATABASE ' + name)
  url.pathname = '/' + name
  const db = database(url.href)
  afterAll(async () => {
    await db.$disconnect()
    try {
      await admin.query('DROP DATABASE ' + name)
    } finally {
      await admin.end()
    }
  })
  const migration = new Client({ connectionString: url.href })
  await migration.connect()
  try {
    const dirs = await readdir('prisma/migrations', { withFileTypes: true })
    for (const dir of dirs.filter(d => d.isDirectory()).map(d => d.name).sort()) {
      await migration.query(await Bun.file('prisma/migrations/' + dir + '/migration.sql').text())
    }
  } finally {
    await migration.end()
  }
  beforeEach(async () => {
    await db.$executeRaw`TRUNCATE players, roam_worlds, runtime_entries RESTART IDENTITY CASCADE`
  })
  return db
}

type Headers = Record<string, string>
export function harness(db: Database, env: Record<string, string> = {}, request?: Services['request']) {
  const config = settings(env)
  const services: Services = {
    db, config, relay: new Relay(config.realtime), request: request ?? (async () => { throw new Error('Unexpected outbound request') }),
  }
  const app = createApp(services)
  async function call(method: string, path: string, body?: unknown, auth: string | Headers = {}, ip = '192.0.2.1') {
    const headers = typeof auth === 'string' ? { authorization: 'Bearer ' + auth } : auth
    return app.request('http://game.test/api' + path, {
      method, headers: { 'content-type': 'application/json', ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    }, { address: ip })
  }
  async function json(status: number, ...args: Parameters<typeof call>) {
    const response = await call(...args)
    const data = await response.json() as any
    expect(response.status, args[0] + ' ' + args[1] + ' ' + (data.message ?? '')).toBe(status)
    return data
  }
  async function guest(name = 'テスト', ip?: string): Promise<{ id: number, token: string, name: string }> {
    return json(201, 'POST', '/players', { name }, {}, ip)
  }
  return { call, json, guest, services, app }
}

export const profile = { AUTHENTIK_BASE_URL: 'https://id.test', AUTHENTIK_CLIENT_ID: 'test-client',
  AUTHENTIK_CLIENT_SECRET: 'test-secret', TRUST_PROXY: 'true' }

export function readCookie(r: Response, name: string) {
  return r.headers.getSetCookie().find(cookie => cookie.startsWith(name + '='))?.split(';')[0] ?? ''
}

export const asClient = (cookie: string) => ({ cookie, 'x-touge-client': '1' })

export function memberHarness(db: Database) {
  const info = { sub: 'test-subject', preferred_username: '会員' }
  const client = harness(db, profile, async url =>
    Response.json(url.endsWith('/token/') ? { access_token: 'test-access' } : info))
  async function login() {
    const start = await client.call('GET', '/auth/login')
    const cookie = readCookie(start, 'touge_login')
    const response = await client.call('GET', '/auth/callback?code=test&state=' + cookie.split('=')[1], undefined, { cookie })
    expect(response.headers.get('location')).toBe('/?login=ok')
    return asClient(readCookie(response, 'touge_session'))
  }
  return { ...client, info, login }
}
