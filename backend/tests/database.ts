import { readdir } from 'node:fs/promises'
import { Client } from 'pg'
import { database } from '../src/database'
import { databaseUrl } from '../src/database-url'

/** Each suite owns a freshly named database. Never reset or drop a database specified by the caller. */
export async function testDatabase() {
  if (!['local', 'testing'].includes(process.env.APP_ENV ?? '')) throw Error('Use the development or test stack.')
  const name = 'touge_test_' + crypto.randomUUID().replaceAll('-', '')
  const url = new URL(databaseUrl())
  url.pathname = '/postgres'
  const admin = new Client({ connectionString: url.href })
  await admin.connect()
  try {
    await admin.query('CREATE DATABASE ' + name)
  } catch (error) {
    await admin.end()
    throw error
  }
  url.pathname = '/' + name
  const db = database(url.href)
  const dispose = async () => {
    try {
      await db.$disconnect()
      await admin.query('DROP DATABASE ' + name)
    } finally {
      await admin.end()
    }
  }
  try {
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
    return { db, dispose }
  } catch (error) {
    await dispose()
    throw error
  }
}
