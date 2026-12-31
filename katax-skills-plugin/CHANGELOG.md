# Changelog - katax-skills

## 1.7.0 - 2026-12-31

### Added
- `claude-workspace` skill: set up, review or clean up a Claude Code workspace in any project. Decides where each
  instruction belongs (CLAUDE.md, path-scoped rule, skill, subagent, hook, permission rule, MCP), how to write rules
  that stick, and how to run headless/CI and review unattended work. References: `claude-md.md`,
  `skills-and-agents.md`, `hooks-and-permissions.md`. Script `audit-claude-config.mjs`: inventory with context cost
  and lint (imports, skill descriptions and size, unlinked references, subagent allowlists, literal secrets, missing
  hook scripts).
- `ai-engineering` skill: best practices for anything that consumes an LLM, not only code: prompting, tools and MCP
  servers, agents and workflows (agentic loop, enforcement points, subagents), structured output with validation and
  retry, context and reliability (exact facts, escalation, provenance, prompt injection), RAG, evals, and
  unattended scheduled agents (`automations.md`: bookmarks instead of fixed windows, failed reads reported as
  unreadable, re-verify before acting, writes counted only when confirmed, read-only preferences re-read every run,
  least privilege and a budget cap of 3 to 5× a normal run; from the claude.dev post "Building Effective Agent
  Automations"). Model IDs
  and SDK syntax are left to `claude-api`, katax MCP implementation to `katax-mcp-server`.

### Changed (review of the full claude.dev blog, 25 posts)
- Both skills follow current-model guidance: no boosters (IMPORTANT/MUST), no "think step by step" or reasoning
  scaffolds (use effort/thinking; written-out reasoning can be refused), judgment cues over rigid rules, interface
  design (enums, strict schemas) over examples, goal and completion criteria over prescribed steps.
- `claude-workspace`: CLAUDE.md keeps only what the code can't tell Claude (no folder trees or code descriptions);
  new `verification-and-review.md` (acceptance tests first, verify skill, `scripts/check.sh`, Stop hook that exits 2
  since exit 1 counts as a broken hook, CI with CODEOWNERS and branch rules, REVIEW.md with a nit cap, round caps,
  risk-tiered human review, mining repeated comments into rules) and `long-runs-and-cost.md` (effort levels, auto
  mode tuning with `$defaults`, deny rules for what can't be undone, sandbox, cloud sessions, orchestration and
  dynamic workflows, cost and cache hygiene, mods). Skills reference: the nine skill categories, gotchas sections,
  no railroading, descriptions as trigger conditions, on-demand hooks, memory in `${CLAUDE_PLUGIN_DATA}`.
- `ai-engineering`: forced `tool_choice` and non-default sampling are rejected by some newer models (use `auto` +
  `strict` tools or structured outputs; check `stop_reason` before parsing); new `caching-and-cost.md` (prefix
  stability, cache breakers, cache-safe compaction, cost per completed task); evals rewritten around hillclimbing
  (train/test split, noise floor, checkable-claim rubrics, judge different from the model under test); agents
  reference gains harness slimming, dynamic workflow patterns, model routing and multi-agent safety; RAG notes when
  agentic search beats pre-retrieval.

## 1.6.1 - 2026-12-10

### Changed
- `katax-security-audit` delegates by size instead of always: scopes of at most 2 groups and 12 units (most `diff`
  runs, a single `resource`) are hunted in the main conversation with the same checklist and hunt-file format;
  hunters only for larger scopes. Following Anthropic's guidance against mandatory delegation to fixed-role
  sub-agents (it duplicated lookups and raised cost without better results).
- Verification stays with fresh verifiers (independent check of finished work), started in parallel, one round each.
  The "second look" at critical/high findings is now done by the orchestrator against the cited lines; a new
  verifier only if the record changed after verification, at most once per finding.

## 1.6.0 - 2026-12-08

For katax-service-manager 0.7.0 and katax-cli 1.8.0: the app creates its own clients in `src/infra/*` and
registers them with `katax.register()`; `katax.database()` / `db()` / `socket()` / `ws()` / `cron()` / `cache()` are
deprecated (removed in 1.0, not before 2027-03-08).

### Changed
- `katax-service-manager` skill rewritten for 0.7.0: `katax.register()`, shutdown order and `shutdownTimeoutMs`, the
  infra modules, `katax.logger.log()` (console-style), child loggers reaching transports, bridge/heartbeat/
  transports with native clients (the bridge reads on its own duplicate connection), health with `resources`, PM2
  `kill_timeout`, the deprecation table and the migration steps. The deprecated API keeps a short reference.
- `katax-cli` skill for 1.8.0: `katax add infra http|postgres|redis|cron|socket`, the cron prompt, the new
  `index.ts` order, `kill_timeout` in `ecosystem.config.cjs`.
- `katax-ecosystem`:
  - templates: `shared/db.ts` uses `getPool()` (same `db()`, `withTransaction`, `SqlExecutor`, `Tx`, `lockKey`);
    `shared/rate-limit.store.ts` uses `getRedis()` lazily (no separate `ratelimit` connection, `RATE_LIMIT_REDIS_NAME`
    removed); `job-lock.utils.ts` and `migrations.ts` borrow from `getPool()`; `runExclusive` is now only for cron
    without Redis or the deprecated `katax.cron()`.
  - `production-hardening.md`: bootstrap with `src/infra/*`, one Redis client (blocking reads on a duplicate),
    dashboard streams with native clients and numeric `maxLen`, Socket.IO CORS from `cors.config.ts`, PM2
    `kill_timeout`. `workers-and-cron.md` / `concurrency.md` §8: `schedule()` with its Redis lock.
    `security.md` §7: socket auth with an `io.use()` middleware. `migrations.md` §3: after `connectPostgres()`.
  - `known-issues.md`: B4/B11 updated, new B14 (PM2 SIGKILL / shutdown order) and B15 (logs missing from transports).
- `katax-project-builder` agent: wires connections through `src/infra/*` and migrates off the deprecated API.
- `katax-mcp-server`: Redis (older OAuth store) is the app's `getRedis()`.

### Added (`katax-audit.mjs`)
- `deprecated-katax-api` (warn, katax-service-manager >= 0.7): `katax.database/db/socket/ws/cron/cache`,
  `cronService`, name-based `bridge`/`heartbeat`.
- `katax-service-manager-version` (warn): below 0.7.0. `pm2-kill-timeout` (warn): `ecosystem.config.cjs` without
  `kill_timeout`.
- `db-in-controller` also catches `getPool()`.

### Fixed (`katax-audit.mjs`)
- `redis-maxlen-number` only fires on katax-service-manager <= 0.6.1 (0.6.2+ coerces numbers); it flagged correct
  code on newer versions.
- `sql-outside-repository` no longer flags the `SELECT 1` health checks in `src/infra/*.ts`, which made the hook
  block every project generated by katax-cli 1.8.

## 1.5.1 - 2026-11-20

### Fixed
- `known-issues.md` B13 (new) + `katax-audit.mjs` rule `redis-maxlen-number`: a numeric arg to any raw `redis(...)`
  call — `RedisTransport`'s `maxLen`, `CacheService.set`'s `ttl`/`.expire`'s `seconds`/`.incrBy`'s `increment` —
  threw `"arguments[N] must be of type string | Buffer, got number instead"` on katax-service-manager <= 0.6.1.
  `maxLen` hit hardest: it throws on **every single log call**, not only once trimming actually kicks in. Found
  across 11 production APIs that had just added `maxLen` following the skill's own (wrong) example.
  - **Fixed at the root in katax-service-manager 0.6.2**: `RedisAdapter.redis()` now coerces every numeric arg to
    a string before `sendCommand()`, so no caller needs its own cast. Upgrade to drop the workaround.
  - `katax-service-manager` skill: fixed the `RedisTransport` example and rewrote the gotcha to describe the real
    fix (0.6.2) with the <= 0.6.1 workaround as a fallback.
  - `katax-ecosystem` → `production-hardening.md` §6: the dashboard log-stream example never had `maxLen` at all,
    so streams grew unbounded (one hit ~15M entries / ~2GB in Redis before this). Added it.

## 1.5.0 - 2026-11-19

### Changed
- `/katax-skills:katax-new-api` and `/katax-skills:katax-add-resource` now run in the main conversation: scope
  interview first, then they start the `katax-project-builder` agent with the spec as its contract. The agent
  returns open decisions instead of guessing when it gets no spec.

### Added
- Skill `katax-security-audit` (`/katax-skills:katax-security-audit [diff <ref> | resource <name> | full]`): security
  audit with independently verified findings, adapted from Cloudflare's `security-audit-skill` (coverage ledger,
  isolated hunters, a fresh verifier per candidate, schema-checked records) but cheaper: the inventory, the coverage
  critic, record validation, carry-over between runs and the report are scripts.
  - `katax-routes.mjs`: endpoints with full path and inherited middleware, handler → validator / controller,
    MCP tools (grouped with their REST twin), socket events, cron jobs, risk hints, hunting groups, per-unit file
    hash; `--diff <ref>` scope; `--md` table.
  - `katax-findings.mjs`: `ledger`, `gaps` (required check classes per unit), `findings` (per-status fields,
    units exist, file:line exists), `carry` (reuse unchanged units from a previous run), `report`.
  - References: `checklist.md` (21 classes, katax-specific), `records.md` (run folder outside the repo, formats,
    severities).
- Skill `scope-interview` (any project): before a new API or a feature that leaves decisions open, rounds of at
  most 4 questions with a recommended default each (problem and outcome, scope must / later / no, flows and
  acceptance criteria, data, permission matrix, architecture, non-functional, rollout), reading the repository
  first so it never asks what the code answers; ends in a spec from `assets/spec-template.md` and a go from the
  user. Unattended, it takes the defaults and lists them as assumptions.
- Agents `katax-security-hunter` (read-only, writes only its hunt file) and `katax-security-verifier` (read-only,
  tries to disprove one candidate).

## 1.4.0 - 2026-11-19

### Added
- Skill `test-strategy` (any language or framework): investigate the stack and the existing suite first, propose a
  way of working and ask which runner and how far to go ("necessary" or "optimize as much as possible"), value
  filters, one rule at one level, an optimize procedure (inventory, keep/merge/rewrite/delete, mutation testing on
  critical modules) and a report format. References: `frameworks.md` (detection, defaults per stack, real
  databases in tests, mutation tools) and `examples.md` (before/after cases).
- Migrations: runner template (`shared/migrations.ts` + `repositories/migrations.repository.ts`) that creates
  `schema_migrations` if missing, takes a PostgreSQL advisory lock, applies each pending `migrations/NNN_name.sql`
  in its own transaction, warns when an applied file changed (checksum) and supports a baseline for existing
  databases (`MIGRATIONS_BASELINE_THROUGH`). Runs from katax's `afterInit` hook with its own `pg.Client` and an optional
  table-owner user (`DB_MIGRATIONS_USER`), or after `katax.database()` with a pooled client. Always asks the user before adding `migrations/` (a public repository exposes the
  schema); unattended runs put the SQL in the report instead. Reference `migrations.md`, known issue D10, audit rule `migration-not-idempotent`.

### Changed
- Tests no longer say "Vitest, the only runner": use the project's runner (Vitest by default for new katax
  projects, one runner per repository) and prefer endpoint tests against a real database built by the migrations;
  the agent loads `test-strategy` before writing tests.

## 1.3.0 - 2026-11-19

Lessons from building and hardening a real multi-repo katax system (API + worker + file service): authorization
that silently disappeared, cross-parent lookups, token confusion between issuers, uploads, Redis, and tooling
that broke deploys.

### Added
- Commands that run the `katax-project-builder` agent from the `/` menu: `katax-new-api`, `katax-add-resource`,
  `katax-audit-api` (skills with `context: fork`, slash-only).
- Audit rules: `multer-param-charset`, `upload-in-memory`, `missing-eslint-config`, `pnpm-release-age-katax`;
  `katax-core-version` now asks for `^1.6.7`.
- Known issues D7-D9, C7, S9-S14, B9-B12, T4-T5 (missing columns reaching production, legacy triggers, orphaned
  external resources, overlapping client saves, IDOR through child ids, interchangeable tokens, mangled upload
  names, client-supplied file types, MCP tools weaker than REST, authorization living only in validators,
  katax-core <= 1.6.6 skipping `asyncRefine`, uploads buffered in RAM, Redis clients without an error listener,
  pnpm's 24 h release age, missing ESLint config and mixed runners, dead checks).
- `workers-and-cron.md`: cleaning up external resources (soft delete + retention job + compensation).
- Agent: "Working in someone else's repositories" (git instructions, `.env*`, line endings, minimal lockfile edits
  and frozen installs, real-database runs, query counts on hot paths, contract deviations, half-finished work) and
  richer Finish/Report steps.

### Changed
- Standard targets katax-core 1.6.7; required negative authorization tests; real PostgreSQL run of new SQL when
  available; repository hygiene and contracts sections in `katax-ecosystem` SKILL.md.
- `security.md`: `aud` per token issuer; uploads section rewritten (charset, allow-lists, no client-type fallback,
  text detection, streaming, concurrency, check-first); child lookups scoped by the URL parent.
- `jwt.utils.ts` template signs and verifies `aud`.
- `katax-service-manager`: 0.6.1 gotchas (no Redis `'error'` listener, `cache().set` TTL ignored, bridges need
  their own connection).
- `katax-mcp-server`: separate `aud` for MCP tokens; tools never check less than REST.

## 1.2.0 - 2026-10-30

The standard was rebuilt from twelve real katax APIs, taking the best implementation of each topic from
whichever API had it, and everything needed to apply it now ships inside the plugin.

### Added
- `katax-ecosystem/references/`: `concurrency.md` (race conditions and their fixes), `security.md`,
  `auth-and-sessions.md`, `errors.md`, `workers-and-cron.md`, `audit.md`, `known-issues.md` (catalog of issues
  found in real APIs, with how to detect and fix each).
- `katax-ecosystem/assets/templates/`: `db.ts` (SqlExecutor, lockKey), `db-errors.ts`, `jwt.utils.ts`,
  `secret-compare.utils.ts`, `rate-limit.store.ts` + `rate-limit.middleware.ts` (Redis with memory fallback),
  `job-lock.utils.ts` (runExclusive for cron), `cookie.config.ts`, `no-store.middleware.ts`, `db.types.ts`
  (CountRow/IdRow), `dashboard-registry.ts`. All typecheck in a katax-cli 1.7.1 project; the database, lock and
  rate-limit ones were run against PostgreSQL and Redis.
- `katax-ecosystem/scripts/katax-audit.mjs`: audit script (project, file, or hook mode).
- `hooks/hooks.json`: PostToolUse (Write/Edit/MultiEdit) blocks standard violations in the file just written;
  Stop checks changed files and runs `tsc --noEmit` before finishing. Both do nothing outside katax projects.

### Changed
- `katax-cli` skill describes 1.7.1 (`add endpoint` with `--fields`/`--methods`/`--id`/`--public`/sub-resources,
  runtime OpenAPI, reworked deploy) and lists the gaps between the generated code and the standard.
- `katax-ecosystem` SKILL.md is the standard on one page with levels (required / allowed when / prohibited).
- `api-architecture.md` uses a resource generated by katax-cli 1.7.1 plus the standard's fixes, compiled and
  exercised over HTTP.
- `production-hardening.md`: Redis-backed rate limiting with tiers and keys, one Redis connection per use,
  bootstrap with `import 'dotenv/config'` first.
- `katax-service-manager`: initialization order and bootstrap template fixed (the old template ignored
  `LOG_LEVEL` from `.env`); ratelimit connection and jobs in the template.
- `katax-project-builder`: three modes (new project, new resource, audit/migrate); finishes only with audit at
  0 errors, typecheck and tests.
- References no longer point to files in other repositories: every practice carries its code here.

### Removed
- `katax-ecosystem/references/katax-cli.md`, `katax-core.md`, `katax-service-manager.md` (copies of the sibling
  skills that had drifted out of date; the skills themselves are the source).
