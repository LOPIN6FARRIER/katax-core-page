import { getPool } from '../infra/postgres.js';

/**
 * Data access over the pg Pool from src/infra/postgres.ts (katax-cli 1.8
 * `katax add infra postgres`; the app owns the pool, katax closes it on
 * shutdown through katax.register()).
 *
 * - `db()` returns rows: `db().query<Row[]>(sql, params)`.
 * - `SqlExecutor` is what every repository function receives as its last
 *   parameter (`executor: SqlExecutor = db()`): the pool by default, or the
 *   transaction client when a controller/service runs several repository
 *   calls inside one `withTransaction`.
 */
export interface SqlExecutor {
  query<T = unknown>(sql: string, params?: unknown[]): Promise<T>;
}

const pooled: SqlExecutor = {
  query: async <T>(sql: string, params?: unknown[]) => (await getPool().query(sql, params)).rows as T
};

export function db(): SqlExecutor {
  return pooled;
}

/** Same type under the name katax-cli generates (`Tx`). */
export type Tx = SqlExecutor;

/**
 * Runs `fn` inside one transaction on a dedicated pooled client: COMMIT on
 * success, ROLLBACK + rethrow on error, always release.
 *
 * Never send BEGIN/COMMIT through `db().query()`: each pool query may use a
 * different connection, so the statements would not share a transaction.
 */
export async function withTransaction<T>(fn: (tx: SqlExecutor) => Promise<T>): Promise<T> {
  const client = await getPool().connect();
  const tx: SqlExecutor = {
    query: async <R>(sql: string, params?: unknown[]) => (await client.query(sql, params)).rows as R
  };
  try {
    await client.query('BEGIN');
    const result = await fn(tx);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Serialises a "check, then write" for one key inside the current
 * transaction (quota, max active sessions, max N per user). The lock is
 * released automatically at COMMIT/ROLLBACK.
 *
 *   await withTransaction(async (tx) => {
 *     await lockKey(tx, `sessions:${userId}`);
 *     ...count, revoke the oldest, insert...
 *   });
 */
export async function lockKey(tx: SqlExecutor, key: string): Promise<void> {
  await tx.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
}
