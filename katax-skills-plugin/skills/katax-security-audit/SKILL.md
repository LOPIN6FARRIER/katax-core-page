---
name: katax-security-audit
description: Security audit of a katax (Express + katax-core) API with evidence-backed, independently verified findings - deterministic endpoint inventory, hunting inline for small scopes and with read-only hunters per resource for large ones, a fresh verifier that tries to disprove each candidate, validated findings.json and report. Scoped by git diff, resource or full codebase, and incremental across runs to keep token use low. Use when the user asks for a security audit, security review, pentest-style review or vulnerability hunt of a katax API, or runs /katax-skills:katax-security-audit.
argument-hint: '[diff <git-ref> | resource <name,...> | full] [path]'
---

# katax security audit

Find real boundary failures in a katax API (who can read or change what), prove each one, and spend tokens only
where a script can't do the work. Method adapted from Cloudflare's open-source `security-audit-skill`: a coverage
ledger, isolated hunters, a separate agent that tries to disprove every candidate, findings checked against a
schema by a script. The difference: katax code has a known shape, so the inventory, the coverage critic, the
record validation and the report are scripts, not agents.

Scripts (Node, no dependencies), in `scripts/` next to this file:
- `katax-routes.mjs`: endpoint / MCP tool / socket / cron inventory → `ledger.json`, with hunting groups.
- `katax-findings.mjs`: `ledger`, `gaps`, `findings`, `carry`, `report` (see its header).

References: `references/checklist.md` (what to check per class), `references/records.md` (run folder, units,
hunter output, findings, severities).

Agents (this plugin): `katax-skills:katax-security-hunter` (read-only, one per group, only when the scope is large)
and `katax-skills:katax-security-verifier` (read-only, fresh, for candidates). You are the orchestrator: run this in
the main conversation, not inside another subagent (subagents can't start subagents).

Delegate only where it pays. A hunter re-reads `architecture.md` and the shared helpers on its own, so for a few
units it costs more than doing the work here and finds nothing extra. A verifier is different: its value is that it
didn't find the candidate, so it is used whenever a finding could be `confirmed`.

## 0. Scope and budget (ask once, then go)

Read `$ARGUMENTS`. If the scope isn't given, ask one question with these options, recommending the first that
applies:

1. **diff** against the default branch or a ref the user names (`main`, `origin/main`, a tag): only units touched
   by changed files, plus changed shared files (middleware, auth, db helpers) and migrations. The everyday choice.
2. **resource**: one or more resources (`workspace`, `node,share`).
3. **full**: everything. Before starting, tell the user how many hunters it means (`ledger.groups.length`) and
   that a previous run's unchanged units will be carried over.

Unattended: diff against the default branch if there are changes, otherwise full with carry-over.

Never run the target's code against production, never send requests to deployed URLs, and don't read `.env*`
values (names only). Running tests or a throwaway database is allowed only if the user said so.

## 1. Inventory (scripts, no model)

```bash
RUN=~/.katax-audit/<repo-name>/run-<N>        # outside the repo; N = last run + 1
mkdir -p "$RUN"
node <this skill>/scripts/katax-routes.mjs <path> --out "$RUN/ledger.json" [--diff <ref>]
node <this skill>/scripts/katax-findings.mjs carry <previous run>/ledger.json "$RUN/ledger.json"   # if a previous run exists
node <plugin>/skills/katax-ecosystem/scripts/katax-audit.mjs <path> > "$RUN/static-audit.txt"
```

For `resource`, keep only those groups (edit the ledger or pass the group list to the hunters). Check the
inventory against reality once: if the summary shows 0 endpoints or a resource you know exists is missing, the
entry point wasn't found (`--entry src/app.ts`). Read `summary.hints` and `globalMiddleware`.

Then write `architecture.md` (≤ 60 lines) from a small, fixed reading list, not from the whole repo: the global
middleware, the auth middleware(s) the ledger names (`authenticate`, `requireJwt`, API key, MCP), the error
middleware, the session / token helpers, and the membership model (the table or helper that decides roles).
Content: token types and what each can do, roles and tenant model, public surfaces, storage and external calls,
known invariants (from the project's CLAUDE.md / README if present). Hunters get this instead of re-reading it.

## 2. Hunt (yourself for small scopes, hunters for large ones)

Count the groups and units still `planned` in the ledger.

**Small** (at most 2 groups and at most 12 units: most `diff` runs and a single `resource`): hunt them yourself,
in this conversation. Same rules as the hunter agent (`<plugin>/agents/katax-security-hunter.md`): `references/checklist.md`,
only the unit files plus what they call, a check per required class with file:line evidence, no severity. Write
`$RUN/hunt-<group>.json` in the same `records.md` format so the scripts below work unchanged.

**Large** (anything bigger, `full` runs): for each group with units still `planned`, start `katax-skills:katax-security-hunter` with:
- the path, the run folder, the group id, and its units copied from the ledger (only that group's JSON);
- `architecture.md`, `references/checklist.md`, and the line "static rules already covered: see static-audit.txt";
- the output file: `$RUN/hunt-<group>.json` in the `records.md` hunter format.

Run up to 6 hunters at a time; if you can see elapsed time, keep that many running until the groups run out. Merge each hunter's `units` into the ledger (status, checks, skipReason), then:

```bash
node <this skill>/scripts/katax-findings.mjs ledger "$RUN/ledger.json"
node <this skill>/scripts/katax-findings.mjs gaps "$RUN/ledger.json"
```

`gaps` is the coverage critic: units missing a required class. Cover only those units again (yourself or one hunter, as in the first pass), once,
with the missing classes named. Whatever is still uncovered gets `skipped` with a reason and appears in the report.

## 3. Verify (fresh verifier, batched)

Collect candidates from all hunter files; merge duplicates by fingerprint (same root cause in several units = one
candidate listing every unit). For each unique candidate start a new `katax-skills:katax-security-verifier` with:
the candidate, `architecture.md`, the path, and nothing from the hunter's reasoning beyond the candidate record.
Its job is to disprove it. Verdicts: `survived` → `confirmed` (the verifier assigns severity), `refuted` →
`rejected` or `hardening` (another layer blocks it but this one is worth adding), `inconclusive` →
`needs_validation` with the open question.

No candidates: skip this step. Several low-impact candidates of the same group (rate limits, info leaks) share one
verifier, at most 3 per verifier. Anything that could be `critical` or `high` gets its own. Start the verifiers
in parallel; each one runs once (no second round for `inconclusive`: that is what `needs_validation` is for).

## 4. Record

Write `$RUN/findings.json` (format in `records.md`), ids `F-001`... in severity order, and validate:

```bash
node <this skill>/scripts/katax-findings.mjs findings "$RUN/findings.json" --ledger "$RUN/ledger.json" --root <path>
```

Fix every problem it lists (missing fields, unknown units, lines that don't exist) before going on.

## 5. Second look at what matters

For each `confirmed` finding rated `critical` or `high`, re-read the cited lines yourself and check the final record
against them (location, attack, fix). Start one more fresh verifier only if the record no longer matches what the
verifier saw (you changed the location, the attack or the fix while writing it up); update the record and re-run
the validator. At most one re-verification per finding.

## 6. Report

```bash
node <this skill>/scripts/katax-findings.mjs report "$RUN/findings.json" --ledger "$RUN/ledger.json" --out "$RUN/report.md"
```

Reply with: the counts, each confirmed finding in one line (severity, title, where), what wasn't covered, and the
run folder. Don't paste the report. Offer next steps, without doing them unasked:
- fix the confirmed findings (the `katax-project-builder` agent, `katax-ecosystem` standard);
- add the regression test each finding names (`test` field), chosen with the `test-strategy` skill (a negative
  authorization test per confirmed authz/IDOR finding);
- run again later: unchanged units are carried, so the next run costs only what changed.

## Keeping token use down

- Scripts do inventory, coverage critic, validation and reporting; agents only judge code.
- Small scopes are hunted here, without hunters; hunters only for large scopes.
- Default to `diff`; `full` runs are incremental (`carry`).
- Hunters read only the files listed in their units plus what those call (repository, shared helper), never the
  whole repo, and stop at the first proof per check; no repo-wide sweeps.
- `architecture.md` is written once and passed to every agent.
- Verifiers get one candidate (or ≤ 3 small ones), not the hunt transcript.
- Mechanical rules come from `katax-audit.mjs`, not from agents.
