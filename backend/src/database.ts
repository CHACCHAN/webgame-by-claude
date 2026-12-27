import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient, type Prisma } from '../generated/prisma/client'
import { databaseUrl } from './database-url'

export type Transaction = Prisma.TransactionClient

export function database(url = databaseUrl()) {
  const adapter = new PrismaPg({
    connectionString: url,
    connectionTimeoutMillis: 5000,
    max: 12,
    options: '-c timezone=UTC',
  })
  return new PrismaClient({ adapter, transactionOptions: { maxWait: 5000, timeout: 10_000 } })
}
export type Database = ReturnType<typeof database>
