import { PrismaClient, Prisma } from "@prisma/client"
import "./config"
export const db = new PrismaClient()
export type Tx = Prisma.TransactionClient
// Serialize short admission, configuration and dispatch decisions across API replicas.
export function locked<T>(run: (tx: Tx) => Promise<T>) {
  return db.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(69422419)`
      return run(tx)
    },
    { timeout: 20000, maxWait: 10000 },
  )
}
export const midnight = () => new Date(new Date().toISOString().slice(0, 10))
export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message)
  }
}
export function check(value: unknown, message: string, status = 400): asserts value {
  if (!value) throw new HttpError(status, message)
}
