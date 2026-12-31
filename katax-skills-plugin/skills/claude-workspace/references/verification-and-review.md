# Verification and review

Give the agent a way to check its own output, then make the check mandatory. A check it can run is cheaper than any
amount of "be careful". Every repeated failure becomes a rule, a hook or a test.

## Define done before coding

1. **Acceptance tests first.** Before changing code, have Claude write tests that describe done from the user's
   view ("users stay logged in after the move"). Review them, commit them, then deny edits to them.
2. **Tests that are hard to fool**, in priority order:
   - **End-to-end**: a real flow (add to cart → checkout → confirmation). Failures come with the step, screenshot,
     trace.
   - **Property**: invariants plus generated inputs (fast-check, Hypothesis, proptest). Round-trip
     (`decode(encode(x)) == x`), invariants ("balance never negative"), idempotency (running twice = once),
     equivalence (optimized == naive).
   - **Differential** (migrations): old and new on the same inputs; normalize irrelevant differences; keep an
     approved-changes list.
3. **Confirm new tests fail** on the broken or half-finished fix.

## The verify skill

`.claude/skills/verify/SKILL.md`, next to the code it covers: exact commands to install, start, seed data and
exercise a change. It must work from a fresh clone, headless, with test data, and it must require evidence.

```markdown
---
name: verify
description: Run the web app and exercise a change end to end. Use before committing.
---
1. Start the stack with `npm run dev:stack`.
2. Wait for /healthz on port 3000 to return 200.
3. Exercise the changed flow and take a screenshot.
4. Report the steps you ran and what you saw. Don't report success without them.
```

Ask Claude to stress-test the verify skill itself: it's your smoke harness, so it must be fast and reliable.

## One check script

`scripts/check.sh`: every check that must pass before a PR. Runs on Ubuntu from a fresh clone, starts its own
services, takes under ~2 minutes, exits non-zero on failure. CI and the Stop hook both call it.

## Stop hook as the gate

```json
{ "hooks": { "Stop": [ { "hooks": [
  { "type": "command", "command": "bash", "args": ["${CLAUDE_PROJECT_DIR}/.claude/hooks/on-stop.sh"], "timeout": 300 }
] } ] } }
```

```bash
#!/bin/bash
# .claude/hooks/on-stop.sh
[ "$CLAUDE_CODE_REMOTE" = "true" ] || exit 0   # optional: only in cloud sessions (hooks run outside the sandbox)
cd "$CLAUDE_PROJECT_DIR" || exit 2
bash scripts/check.sh >&2 && exit 0
echo "Checks failed"
exit 2
```

- Exit 0 = may stop; **exit 2** = failed, stderr goes to Claude and it keeps working; exit 1 or other = treated as
  a broken hook and Claude finishes. Test runners usually exit 1, so wrap them and exit 2 yourself.
- Keep the final `echo`: empty stdout plus "no such file" on stderr can look like a missing script.
- Cap retries (~3): failing code can still slip through, so CI re-checks before merge.
- `/goal` sets a softer, model-judged completion condition for judgment calls.
- Deny edits to the guardrails: `Edit(/.claude/hooks/**)`, `Edit(/.claude/settings*.json)`,
  `Edit(/scripts/check.sh)`, the acceptance test folder.

## Keep checks honest

- Checks live out of reach of the change they judge: review rules load from the base branch, not the PR.
- A review counts only for the current commit.
- Code owners write the checks for their code; each check says why it flagged something.
- **Flaky tests**: never let the agent skip, sleep or retry until green. Find the cause, or delete the test and
  write why. Flakiness teaches rerunning instead of fixing.
- Slow tests reduce how many checks run; move heavy ones before commit or to CI.
- Stamp commits with how they were verified (including `none`). Roll out a commit gate as off → observe (log what
  would be blocked) → enforce, with an escape hatch so the agent can't get stuck.

## CI and branch protection: the final gate

When many sessions open PRs, CI is the one control that's the same for all of them.

- Run `scripts/check.sh` on every PR, unconditionally (skipped jobs count as passed), with no deploy secrets.
- CODEOWNERS for everything that decides what passes: `/.github/`, `/.claude/`, `/scripts/check.sh`,
  `/tests/acceptance/`, `package.json`, `tsconfig.json`.
- Branch rules: PR required, the CI job required by name, code-owner review, resolved conversations, up-to-date
  branch, applied to admins, approvals dismissed on new commits.
- Deploy keys in an environment only the default branch can use.

## AI review

- A **fresh session** reviews, not the author. Split the jobs: a fresh agent finds problems, the PR's agent fixes
  them (it has the context), branch rules decide the merge. The author never approves its own work.
- Several finders in parallel, then verifiers that try to refute each finding; post only what survives.
- Review the diff against the whole repo and the PR's intent; on bug fixes, look for the root cause.

### REVIEW.md

Short, written by code owners, loaded from the base branch:

```markdown
# Review instructions

Failure in this repo means [worst outcome, e.g. "someone sees another user's data"]. That's always Important.

- A claim about behavior needs a file and a line as evidence.
- If a bug is part of a pattern, say so, so every case gets fixed.
- When [this part] changes, check [what broke there last time].
- Skip lockfiles, generated code and anything CI already checks.
- Style and naming are Nits. Report five at most.
- Open the summary with the count of findings; say plainly when there's nothing to fix.
```

- Tag every finding **Important / Nit / Pre-existing**; sort by severity. Pre-existing bugs are labeled so they
  aren't blamed on the author.
- **Cap nits.** A human dismisses a nit in seconds; an agent fixes it, which triggers another commit and review.
  One PR ran 50+ rounds overnight.
- **Cap rounds** (~3, then ask the author to reconsider the approach); after the first passes review only the new
  diff; don't repeat or reopen closed findings. Most of what later rounds flag is old code.
- Every finding gets an answer: fixed, or closed with a reason. Block merge while bug or security findings are open.
- Separate security pass: `/security-review`.

### Human review by risk

| Change | Humans |
| :- | :- |
| Docs, copy | none, once automated review and security pass |
| Ordinary product changes | one (can be the person who prompted the agent) |
| Billing, auth, user data, credentials, CI files, auto-updater | two, or a required owner sign-off |

The change sets the tier, not the author: list risky paths in CODEOWNERS or use a classifier on the diff. A bot's
approval never counts as the human one. Approval covers a specific commit.

## Turn misses into rules

- Promote a recurring comment to a rule only when it appears in **at least two PRs**, is detectable from a diff,
  and a human approves it. CLAUDE.md for coding conventions, REVIEW.md for review-only rules, a lint rule or test
  when it can be mechanical.
- Every few weeks, have Claude mine the last ~50 merged PRs (and reverts) for repeated bugs and propose tests, lint
  rules or REVIEW.md lines.
- Reliability checklist: each item has a trigger readable from the diff, the check, and the incident behind it;
  run only items whose trigger matches.
- Evaluate the reviewer on recreated past incidents with a one-line answer key; track recall, noise (how people
  respond to comments) and rounds-to-pass. Tuning one reviewer beats stacking more.
- Prune: tests, checklists and .md rule files only grow unless someone removes stale entries on a schedule.

## Shipping commands

- `/code-review [effort] [PR] [--fix | --comment]`: review before pushing.
- `/ship`: commit, push, open the PR, review and watch it (acts like `git add -A`; check `git status` first; it
  won't commit rule files, `.claude/` or `.github/`).
- `/steward <PR>`: watch an existing PR to merge (red checks, conflicts, comments). Only on repos where you trust
  everyone who can push to the base branch. Escalations (design, security, three failed pushes) are yours.
