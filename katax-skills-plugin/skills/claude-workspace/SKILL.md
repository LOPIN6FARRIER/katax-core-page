---
name: claude-workspace
description: 'Set up, review or clean up the Claude Code workspace of any project: CLAUDE.md and AGENTS.md, .claude/rules with paths, skills (categories, gotchas, references, scripts, on-demand hooks), subagents, hooks (Stop gates, exit codes, updatedInput), auto mode, deny rules and sandbox, settings.json, .mcp.json, plugins and mods, verification (verify skill, check script, CI, REVIEW.md), effort levels, cloud sessions, cost and cache hygiene, headless runs. Decides where each instruction belongs and audits the existing config with a script. Use when creating or editing anything under .claude/, writing a CLAUDE.md, a skill, a subagent, a hook or a plugin, when Claude ignores or over-applies a rule, when context or cost grows too fast, when preparing a repo for long unattended or parallel runs, or when the user asks how to organize their Claude setup, even if they only say "add this to CLAUDE.md" or "make a skill for X".'
argument-hint: 'What to do? (review the current setup / add a rule, skill, agent or hook / prepare for long runs / set up CI)'
---

# Claude workspace

Best practice has moved from the prompt to the setup. Current models run for hours on their own, so the work is
building an environment where they steer themselves (short, true instructions), are stopped from doing what can't
be undone (deny rules, sandbox), and prove their work (tests, a verify skill, a Stop hook, CI, a fresh reviewer).

Three layers, strongest first. Put each requirement in the strongest one that fits:

1. **What it can do**: tools allowlist, deny rules, sandbox, environment network and secrets. Real guarantees.
2. **What runs every time**: hooks and CI checks. Deterministic.
3. **What it should prefer**: CLAUDE.md, rules, skills, prompts. Guidance only: they raise compliance, never
   guarantee it.

## Step 1: look at what is already there

```bash
node "${CLAUDE_SKILL_DIR}/scripts/audit-claude-config.mjs" .
```

It lists every instruction file with its context cost and flags: CLAUDE.md over 200 lines, `@imports` inside
backticks (silently not imported) or with backslashes, skills without a description or over 1,536 characters,
SKILL.md over 500 lines, references no SKILL.md links to, subagents without `tools`, literal secrets in `.mcp.json`
or settings, hooks pointing at missing scripts, duplicate skill names. `--json` for machine output.

Then, in a session: `/doctor prompt-audit` (outdated, conflicting or model-specific instructions; rerun after every
model change), `/context` (what fills the window), `/permissions` (stale allow rules, recently blocked actions).

## Step 2: decide where each thing goes

| The content is... | Put it in |
| :- | :- |
| Something Claude can't learn from the code: non-obvious gotchas, the exact test command, legacy services referenced indirectly | `CLAUDE.md` (project) |
| Personal, this project only | `CLAUDE.local.md` (gitignored) |
| Personal, every project | `~/.claude/CLAUDE.md`, `~/.claude/rules/`, `~/.claude/settings.json` |
| Only relevant for some files | `.claude/rules/<topic>.md` with `paths:` |
| A procedure, a library's footguns, a runbook, a verification flow | a skill, one category per skill |
| Big intermediate work with a small result, or other tools or model | a subagent |
| Must happen on every edit or before finishing | a hook (Stop, PostToolUse) and CI |
| Must never happen and can't be undone | a `permissions.deny` rule, plus the sandbox |
| Access to an external system | an MCP server in `.mcp.json` |
| Live UI or stateful in-session behavior | a mod (ships inside a plugin) |
| Several of the above, shared across repos or a team | a plugin |

Test for deny rules: "if Claude gets this wrong once, can I take it back?" Wrong code: revert it. Lost uncommitted
work, a leaked secret, a merged PR: deny it.

Details: `references/claude-md.md`, `references/skills-and-agents.md`, `references/hooks-and-permissions.md`,
`references/verification-and-review.md` (acceptance tests, verify skill, check script, Stop hook, CI, REVIEW.md),
`references/long-runs-and-cost.md` (effort, auto mode, cloud sessions, orchestration, cost and cache).

## Step 3: write instructions that work with current models

- **Cut first.** Delete code descriptions and folder trees (Claude reads the code; they go stale), "think hard" /
  "be thorough" (use effort), step-by-step procedures (make them skills), fixes for old mistakes, anything a linter
  or hook enforces.
- **No boosters.** IMPORTANT / MUST / NEVER in caps make current models over-apply the rule. Write it as a normal
  sentence.
- **Judgment over rigid rules.** "Match the surrounding code's comment density, naming and idiom" beats a list of
  comment rules.
- **Say why.** "Use the auth helper in API routes, because it refreshes expired tokens" also tells Claude where it
  doesn't apply.
- **Specific and checkable, with the replacement named**: "use `db.query()` from `shared/db.ts`, not `new Pool()`".
- **No conflicts.** Contradictions between CLAUDE.md, rules, skills and the system prompt make the model spend
  effort reconciling them, and it may pick either one.
- **Hard rules leave prose.** A never/always that must hold becomes a deny rule, hook or CI check; keep one plain
  sentence in CLAUDE.md so auto mode and other surfaces know it.
- **Short.** Under 200 lines per CLAUDE.md. Imports organize but don't reduce cost; path rules and skills do.
- **Let memory be automatic.** Don't hand-save memories into CLAUDE.md where auto memory is on.
- Maintainer notes in block HTML comments (`<!-- ... -->`) are stripped before reaching Claude.

Useful CLAUDE.md lines for long runs (adapt them):

```markdown
When a step doesn't need my input, keep going. Stop and ask only when you can't continue without me, or before
anything destructive: deleting data, force-pushing, changing anything outside this repository.
Run the tests for what you changed, once, and the full suite once at the end.
Do what I asked. If you notice other work worth doing, list it at the end and leave it alone.
End every run with three headings: Blocked on me, Changed, Found.
```

For a skill or subagent the `description` is a trigger condition, not a summary: what it does and the phrases that
should fire it. See `references/skills-and-agents.md`.

## Step 4: verify the setup

1. Re-run the audit script: no new findings.
2. Fresh session (resumed ones carry stale context): one prompt that should trigger the new rule/skill/agent, one
   that shouldn't.
3. Hooks: trigger the event, check the exit code and output; `/hooks` shows what is registered, `claude --debug`
   logs.
4. Plugins: `claude --plugin-dir ./my-plugin`, `/reload-plugins` after edits, `claude plugin validate`.

## Working sessions well

- **Spec first, then effort to match.** Give the goal and the "done" check; for features, let Claude interview you
  about gaps. Low effort to implement and iterate while you're in the loop, high to verify, max for long
  autonomous work. Effort fixes missed edge cases, not a wrong approach: for that, improve the spec.
- **Plan** for changes over ~5 files or architectural work; go direct for a one-file bug with a clear error.
- **Context**: `/clear` between unrelated tasks; `/compact <what to keep>` at a natural break; `/rewind` to drop a
  path. Long task lists live in a file (`TASKS.md`), not the scrollback.
- **Stale sessions**: resume and fork replay old tool results. If files changed, start fresh with a summary of
  what changed.
- **Parallel work**: one worktree or cloud session per task, never two on the same files.
- **Mid-run additions**: type the follow-up while Claude works instead of restarting.
- **Unattended work**: read the diff, not the summary; tests are a gate, not a promise; a fresh session reviews
  cold. Start with "Blocked on me" in the final summary.
- **Long outputs** (specs, plans, reviews, explainers over ~100 lines): ask for an HTML file. It's easier to read
  and review than Markdown, and it works as a reference for the next session.
- Prefer Write/Edit over `echo > file` in Bash: no quoting hazards, and the diff is shown.
