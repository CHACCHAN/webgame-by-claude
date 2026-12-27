import { database, type Database } from './database'

interface BotRecord {
  player_name: string
  track_id: string
  car_id: string
  time_ms: number
  sector_ms: number[]
  ghost?: { format: number, interval_ms: number, frame_count: number, data: string }
}

/** Keep stable run and ghost IDs across restarts. Only replace regenerated house times. */
export async function seed(db: Database) {
  const records: BotRecord[] = await Bun.file('database/seeders/data/bot_runs.json').json()
  return db.$transaction(async tx => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('touge:seed'))`
    let changed = 0
    for (const { player_name: name, track_id, car_id, time_ms, sector_ms, ghost } of records) {
      const bot = await tx.player.findFirst({ where: { name, is_bot: true } })
        ?? await tx.player.create({ data: { name, is_bot: true, created_at: new Date() } })
      const where = { player_id: bot.id, track_id, car_id }
      if (await tx.run.findFirst({ where: { ...where, time_ms } })) continue
      await tx.run.deleteMany({ where })
      await tx.run.create({ data: {
        ...where, time_ms, sector_ms, mode: 'time_attack', client_version: 'seed', created_at: new Date(),
        ghost: ghost ? { create: { ...ghost, created_at: new Date() } } : undefined,
      } })
      changed++
    }
    return changed
  }, { timeout: 60_000 })
}

if (import.meta.main) {
  const db = database()
  try {
    console.info('Updated house times', await seed(db))
  } catch {
    console.error('Unable to seed the house times. Check migrations and the bot record file.')
    process.exitCode = 1
  } finally {
    await db.$disconnect()
  }
}
