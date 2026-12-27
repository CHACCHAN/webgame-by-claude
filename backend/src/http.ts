import type { Relay } from './realtime'
import { createHash } from 'node:crypto'
import type { Context, Hono, MiddlewareHandler } from 'hono'
import type { z } from 'zod'
import type { Player } from '../generated/prisma/client'
import type { Config } from './config'
import type { Database } from './database'

export type Env = {
  Bindings: { address?: string }
  Variables: { player: Player, ip: string, secure: boolean, started: number }
}
export type Api = Hono<Env>
export type Ctx = Context<Env>
export type Middleware = MiddlewareHandler<Env>
export interface Services {
  db: Database
  now?: () => number
  relay: Relay
  config: Config
  request: (url: string, init: RequestInit) => Promise<Response>
}

type Failure = 400 | 401 | 403 | 404 | 409 | 410 | 413 | 415 | 422 | 429 | 500 | 502 | 503
export class ApiError extends Error {
  constructor(readonly status: Failure, message: string, readonly errors?: Record<string, string[]>) {
    super(message)
  }
}

export function fail(status: Failure, message: string): never {
  throw new ApiError(status, message)
}

export function invalid(field: string, message = 'Invalid value.'): never {
  throw new ApiError(422, message, { [field]: [message] })
}

/** The original PostgreSQL IDs and millisecond timestamps are bigint, the client uses JSON numbers. */
export const stringify = (data: unknown) => JSON.stringify(data, (_, value) => {
  if (typeof value !== 'bigint') return value
  const n = Number(value)
  if (!Number.isSafeInteger(n)) throw new RangeError('ID exceeds the client range')
  return n
})

export function send(c: Ctx, data: unknown, status: 200 | 201 | 202 | Failure = 200) {
  return c.body(stringify(data), status, { 'Content-Type': 'application/json; charset=utf-8' })
}

export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const errors: Record<string, string[]> = Object.create(null)
  for (const issue of result.error.issues.slice(0, 20)) {
    const key = issue.path.join('.') || 'body'
    ;(errors[key] ??= []).push('Invalid value.')
  }
  throw new ApiError(422, 'Invalid request.', errors)
}

export async function body<T>(c: Ctx, schema: z.ZodType<T>): Promise<T> {
  const text = await c.req.text()
  if (!text.length) return parse(schema, {})
  if (!/^application\/json\b/i.test(c.req.header('content-type') ?? '')) fail(415, 'Expected JSON.')
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    fail(400, 'Invalid JSON.')
  }
  return parse(schema, data)
}

export const hash = (token: string) => createHash('sha256').update(token).digest('hex')
export const publicPlayer = ({ id, name }: Player) => ({ id, name })

/** The game and its WebSocket relay share a single process. Short windows expire in memory.
 * Separate persistent quotas protect the paid desk and survive restarts. */
export function limit(name: string, perAddress: number, seconds = 60, perPlayer?: number): Middleware {
  const counts = new Map<string, { until: number, count: number }>()
  function check(c: Ctx, key: string, max: number, ms: number) {
    const now = Date.now()
    let entry = counts.get(key)
    if (!entry || entry.until <= now) {
      if (counts.size >= 1024) {
        for (const [id, row] of counts) if (row.until <= now) counts.delete(id)
      }
      if (counts.size >= 50_000) fail(429, 'Too many requests.')
      entry = { until: now + ms, count: 0 }
      counts.set(key, entry)
    }
    if (++entry.count > max) {
      c.header('Retry-After', String(Math.ceil((entry.until - now) / 1000)))
      fail(429, 'Too many requests.')
    }
  }
  return async (c, next) => {
    if (perPlayer) check(c, 'player:' + c.var.player.id, perPlayer, 60_000)
    check(c, name + ':' + c.var.ip, perAddress, seconds * 1000)
    await next()
  }
}
