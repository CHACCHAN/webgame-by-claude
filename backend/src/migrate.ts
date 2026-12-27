import { Client } from 'pg'
import { databaseUrl } from './database-url'

/** Only the schema of the last release before Prisma can be baselined. Never execute diff output. */
const legacyDrop = /^DROP TABLE "(cache|cache_locks|failed_jobs|job_batches|jobs|migrations)";$/

async function migrate(...args: string[]) {
  const proc = Bun.spawn([process.execPath, '--bun', 'prisma', 'migrate', ...args], {
    stdout: 'pipe', stderr: 'pipe', env: { ...process.env, NO_COLOR: '1' },
  })
  const [code, out, err] = await Promise.all([
    proc.exited, new Response(proc.stdout).text(), new Response(proc.stderr).text(),
  ])
  // CLI diagnostics can contain the database address. Share only the Prisma error code.
  if (code !== 0) throw new Error('Prisma migrate ' + args[0] + ' failed ' + (err.match(/\bP\d{4}\b/)?.[0] ?? ''))
  return out
}

async function connect() {
  const until = Date.now() + (Number(process.env.DB_WAIT_SECONDS) || 0) * 1000
  const connectionString = databaseUrl()
  for (;;) {
    const client = new Client({ connectionString, connectionTimeoutMillis: 5000 })
    try {
      await client.connect()
      return client
    } catch (error) {
      await client.end().catch(() => {})
      if (Date.now() >= until) throw error
      await Bun.sleep(1000)
    }
  }
}

export async function deploy() {
  const client = await connect()
  try {
    // Serialize detection and resolve across overlapping starts. Prisma locks deploy independently.
    await client.query("SELECT pg_advisory_lock(hashtext('touge:bootstrap'))")
    const result = await client.query<{ tablename: string }>(
      'SELECT tablename FROM pg_tables WHERE schemaname = current_schema()',
    )
    const tables = new Set(result.rows.map(row => row.tablename))
    if (tables.size && !tables.has('_prisma_migrations')) {
      if (!tables.has('migrations') || !tables.has('players') || !tables.has('roam_worlds')) {
        throw new Error('Expected an empty database or a complete game database. Check the backup and migration history.')
      }
      const last = await client.query('SELECT 1 FROM migrations WHERE migration = $1', [
        '2026_12_24_000001_create_roam_tables',
      ])
      if (!last.rowCount) throw new Error('Missing the street-scenes migration. Complete the previous upgrade first.')
      const diff = await migrate('diff', '--from-config-datasource', '--to-schema', 'prisma/schema.prisma', '--script')
      const statements = diff.split('\n').map(s => s.trim()).filter(s => s && !s.startsWith('--'))
      if (!statements.length || !statements.every(sql => legacyDrop.test(sql))) {
        throw new Error('Game schema differs from 0001_game. Refusing to mark it as applied.')
      }
      await migrate('resolve', '--applied', '0001_game')
      console.info('Recognized the previous game schema. All tables retained.')
    }
    await migrate('deploy')
    console.info('Prisma migrations are current.')
  } finally {
    await client.end()
  }
}

if (import.meta.main) {
  try {
    await deploy()
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    console.error(/^(Prisma migrate|Expected an|Missing the|Game schema)/.test(message)
      ? message : 'Database unavailable. Check the database configuration and logs.')
    process.exitCode = 1
  }
}
