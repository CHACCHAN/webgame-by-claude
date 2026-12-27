import { defineConfig } from 'prisma/config'
import { databaseUrl } from './src/database-url'

export default defineConfig({
  schema: 'prisma',
  migrations: { path: 'prisma/migrations', seed: 'bun src/seed.ts' },
  datasource: { url: databaseUrl() },
})
