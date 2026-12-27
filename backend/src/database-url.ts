import { readFileSync } from 'node:fs'

/** Production also accepts the individual settings used by the existing chart. */
export function databaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  if (!env.DB_PASSWORD_FILE && env.DATABASE_URL) return env.DATABASE_URL
  const url = new URL('postgresql://localhost')
  url.hostname = env.DB_HOST || 'localhost'
  url.port = env.DB_PORT || '5432'
  url.username = encodeURIComponent(env.DB_USERNAME || 'touge')
  url.password = encodeURIComponent(env.DB_PASSWORD_FILE
    ? readFileSync(env.DB_PASSWORD_FILE, 'utf8').trimEnd()
    : env.DB_PASSWORD || '')
  url.pathname = '/' + encodeURIComponent(env.DB_DATABASE || 'touge')
  if (env.DB_SSLMODE) url.searchParams.set('sslmode', env.DB_SSLMODE)
  return url.toString()
}
