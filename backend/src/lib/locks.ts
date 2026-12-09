import type { Prisma } from "@prisma/client";

/**
 * Transaction-scoped Postgres advisory lock, released on commit or rollback.
 * Shared locks on the same key coexist; an exclusive lock waits for all of them.
 *
 * Lock order, so concurrent transactions cannot deadlock:
 *   ["user", id] -> ["schedule", barber] (shared) -> [barber, startsAt]
 * Creating time off takes only ["schedule", barber] exclusively.
 */
export async function takeLock(transaction: Prisma.TransactionClient, key: readonly string[], mode: "exclusive" | "shared" = "exclusive") {
  const lockKey = JSON.stringify(key);
  if (mode === "shared") {
    await transaction.$queryRaw`
      WITH lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock_shared(hashtextextended(${lockKey}, 0))
      )
      SELECT 1 FROM lock
    `;
    return;
  }
  await transaction.$queryRaw`
    WITH lock AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))
    )
    SELECT 1 FROM lock
  `;
}

/** Held shared by every booking insert and exclusively while time off is created. */
export const scheduleLockKey = (barber: string) => ["schedule", barber] as const;
