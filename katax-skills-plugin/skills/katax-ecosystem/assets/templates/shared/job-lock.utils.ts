import { katax } from 'katax-service-manager';
import { getPool } from '../infra/postgres.js';

/**
 * Runs a cron/background job only if no other process is running it, with a
 * PostgreSQL advisory lock.
 *
 * Projects with Redis don't need this: `schedule()` from src/infra/cron.ts
 * (katax-cli 1.8) already takes a Redis lock per run. Use it for jobs in an
 * API without Redis, for a worker outside cron, or for code still on the
 * deprecated katax.cron().
 *
 * With more than one PM2 instance (or an old process still draining during a
 * reload) every instance fires the same schedule. A session-level
 * advisory lock on a dedicated client makes the others skip that run instead
 * of doing the work twice. The lock is released when the job ends or the
 * connection drops.
 *
 *   schedule({ name: 'trash-purge', schedule: '0 * * * *', lock: false,
 *     task: () => runExclusive('trash-purge', () => trashService.purgeExpired()) });
 */
export async function runExclusive<T>(jobName: string, job: () => Promise<T>): Promise<T | null> {
  const client = await getPool().connect();
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_lock(hashtext($1)) AS locked',
      [`job:${jobName}`]
    );
    if (!rows[0]?.locked) {
      katax.logger.info({ message: `[job] ${jobName} already running elsewhere, skipped` });
      return null;
    }
    const started = Date.now();
    try {
      const result = await job();
      katax.logger.info({ message: `[job] ${jobName} finished`, durationMs: Date.now() - started });
      return result;
    } catch (error) {
      // A failing job is logged, never allowed to crash the process.
      katax.logger.error({ err: error, message: `[job] ${jobName} failed` });
      return null;
    } finally {
      await client.query('SELECT pg_advisory_unlock(hashtext($1))', [`job:${jobName}`]).catch(() => undefined);
    }
  } finally {
    client.release();
  }
}
