# Workers, cron and background jobs

Background work lives outside controllers, in `src/workers/` (heavy processing) and `src/jobs/` (scheduled
tasks). It calls services and repositories like a controller does and never writes SQL itself.

## Layout

```
src/
├── workers/variants.worker.ts      # image thumbnails / video frames (sharp, ffmpeg)
├── infra/cron.ts                   # schedule(): node-cron + Redis lock, registered with katax (katax-cli 1.8)
├── jobs/sessions-cleanup.job.ts    # one scheduled task per file
├── jobs/index.ts                   # registerJobs(): every schedule() call (called from index.ts)
└── services/cleanup.service.ts     # the logic the jobs call (repositories underneath)
```

## Registering jobs

`src/infra/cron.ts` comes from katax-cli 1.8 (`katax init` with cron, or `katax add infra cron`). `schedule()` never
overlaps runs, logs errors instead of crashing, and on shutdown stops the schedules and waits for running jobs
(it registers itself with `katax.register('cron', ...)`). With `src/infra/redis.ts` present each run takes a Redis
lock (`SET NX PX` + compare-and-delete), so it runs **once across PM2 instances** and across the overlap of
`pm2 reload`.

```ts
// jobs/index.ts
import { schedule } from '../infra/cron.js';
import * as sessionsRepository from '../api/auth/sessions.repository.js';
import { purgeExpiredTrash } from '../services/trash.service.js';

export function registerJobs(): void {
  schedule({
    name: 'sessions-cleanup',
    schedule: '15 3 * * *',
    timezone: 'America/Mexico_City',
    task: () => sessionsRepository.deleteExpiredSessions(30),
  });
  schedule({
    name: 'trash-purge',
    schedule: '0 * * * *',
    lock: { ttlMs: 30 * 60_000 }, // longer than the job can take
    task: purgeExpiredTrash,
  });
}
```

Call `registerJobs()` in `index.ts` after `connectRedis()` (the lock uses the client).

- **No Redis in the API** (`infra/cron.ts` generated without the lock): run it as a single PM2 instance, or wrap the
  task in **`runExclusive`** (`assets/templates/shared/job-lock.utils.ts`, a PostgreSQL advisory lock) with
  `lock: false`.
- **Deprecated `katax.cron()`** (katax-service-manager < 0.7 style, removed in 1.0): it fires on every instance;
  until migrated, wrap every task in `runExclusive`.
- **One unique name per job** (`schedule()` throws on a duplicate); the name is also the lock key.
- **Idempotent work**: a run interrupted halfway must be safe to repeat (delete by condition, not by a list
  computed in memory an hour ago; process in batches with `LIMIT`).
- **Retention jobs** for anything that grows without bound: expired sessions, trash past its window, activity
  logs, expired shares and one-time codes.

## Workers (heavy processing)

- Limits are visible constants (`MAX_THUMB_SIDE = 4096`, max frame size, quality) and inputs that become file
  names or sizes are revalidated before touching disk, even if the request schema already checked them: this is
  the boundary with the filesystem.
- A request that triggers heavy work either waits for a bounded synchronous step (a resize) or enqueues the job and
  returns 202; it never runs unbounded work inline.
- Writes the result through a repository (`variantsRepository.saveVariant(...)`).

## Cleaning up external resources

When a row points at something stored elsewhere (a file in a storage service, an object in a bucket, a record in
another API):

- Deleting is soft in the app (`deleted_at`, plus who deleted it). A daily job, under `runExclusive` and in
  batches, deletes the external resource for rows past the retention window, then deletes the row. "Not found"
  from the external service counts as done.
- The API's restore uses the same retention cutoff as the job, so the job never deletes something that can still
  be restored.
- If a request stores the external resource and a later step fails (insert, validation), the request deletes it
  before answering; nothing waits for a job to find orphans.
- The job's environment (base URL, key) is checked at boot: without it the job is not scheduled and a warning is
  logged, instead of failing at 3 a.m.

## Prohibited

- SQL in a service, worker or job (`db.query(...)` on a raw connection): move it to a repository so ownership,
  columns and transactions follow the same rules as everywhere else.
- `setInterval` loops instead of `schedule()` (no name, no lock, no shutdown).
- A job without a lock (Redis lock in `schedule()`, or `runExclusive`) when the app can run with more than one
  instance.
