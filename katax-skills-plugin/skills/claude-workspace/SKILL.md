---
name: claude-workspace
description: 'Set up, review or clean up the Claude Code workspace of any project: CLAUDE.md and AGENTS.md, .claude/rules with paths, skills (frontmatter, references, scripts), subagents (tools allowlist, output format), hooks (gates, exit codes, updatedInput), permission modes, settings.json, .mcp.json, plugins, headless and CI runs, and reviewing unattended work. Decides where each instruction belongs (always-on rule, path rule, skill, agent, hook or MCP) and audits the existing config with a script. Use when creating or editing anything under .claude/, writing a CLAUDE.md, a skill, a subagent, a hook or a plugin, when Claude keeps ignoring a rule, when context fills up too fast, when setting up Claude in CI or overnight runs, or when the user asks how to organize their Claude setup, even if they only say "add this to CLAUDE.md" or "make a skill for X".'
argument-hint: 'What to do? (review the current setup / add a rule, skill, agent or hook / set up CI)'
---

# Claude workspace

A Claude Code workspace is configuration that ships with the repo: what loads every session, what loads on demand,
what runs deterministically and what Claude can touch. The goal is the smallest always-on context that still makes
Claude right, with every hard guarantee moved out of prose and into code.

Three layers, in order of strength. Put each requirement in the strongest layer that fits:

1. **Tools allowlist and permission rules**: what an agent *can* do. A tool that isn't granted doesn't exist for
   it. This is the only real guarantee.
2. **Hooks**: deterministic checks on events (before or after a tool, before stopping). They enforce what a rule can only ask for.
3. **Instructions** (CLAUDE.md, rules, skills, prompts): what Claude *should* prefer. They raise compliance, they
   never guarantee it. CLAUDE.md is context, not enforced configuration.

## Step 1: look at what is already there

Run the audit from the project root before changing anything:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/audit-claude-config.mjs" .
```

It lists every instruction file with its size and flags: CLAUDE.md over 200 lines, `@imports` inside backticks
(silently not imported) or with backslashes, skills without a description or with one over 1,536 characters, a
SKILL.md over 500 lines, references that no SKILL.md links to, subagents without `tools`, literal secrets in
`.mcp.json` or settings, hooks pointing at missing scripts, and duplicate skill names. Add `--json` for machine output.

Then read the files it lists. Note contradictions between files: when two instructions conflict, Claude may pick
either one.

## Step 2: decide where each thing goes

| The content is... | Put it in |
| :- | :- |
| A fact needed every session: build/test commands, layout, "always X" conventions | `CLAUDE.md` (project) |
| Personal and per-project, not for the team | `CLAUDE.local.md` (gitignored) |
| Personal, every project | `~/.claude/CLAUDE.md` or `~/.claude/rules/` |
| Only relevant for some files (tests, migrations, one package) | `.claude/rules/<topic>.md` with `paths:` |
| A procedure, checklist or deep reference used sometimes | a skill (`.claude/skills/<name>/SKILL.md`) |
| Work with a big intermediate output and a small result, or that needs other tools | a subagent (`.claude/agents/<name>.md`) |
| Must happen on every edit, or must never happen | a hook or a `permissions.deny` rule |
| Access to an external system | an MCP server in `.mcp.json` |
| Several of the above, shared between repos or a team | a plugin |

Rules of thumb:

- If a line would be needed in every conversation, it's CLAUDE.md. If it's needed only for some tasks, it's a skill.
  A multi-step procedure in CLAUDE.md is paid for in every session and dilutes everything else.
- If breaking it is unacceptable ("never touch prod", "tests must pass"), it's a hook or a deny rule, not a
  sentence. State it in CLAUDE.md as well only if Claude needs to understand why.
- Don't document an MCP startup command in CLAUDE.md: register the server in `.mcp.json`.

Details: `references/claude-md.md` (CLAUDE.md, imports, rules), `references/skills-and-agents.md` (skills,
subagents, plugins), `references/hooks-and-permissions.md` (hooks, modes, settings, MCP config, CI).

## Step 3: write it so it sticks

- **Specific and checkable.** "Use 2-space indentation", "run `pnpm test` before committing", not "format code well".
- **Name the replacement**, not only the ban: "use `db.query()` from `shared/db.ts`, never `new Pool()`".
- **Emphasis is a budget.** `IMPORTANT` / `YOU MUST` work only when they are rare. Spend them on the two or three
  rules that matter most.
- **Explain the why in one clause** when the rule isn't obvious; Claude generalizes better from a reason.
- **Short.** Target under 200 lines per CLAUDE.md. Imports organize a long file but don't reduce its cost, since
  imported files load with it. Path-scoped rules and skills do reduce it.
- **No stale lines.** Every line must still be true. Delete what isn't justified; treat the file like production
  code and review it when the project changes. `/doctor prompt-audit` finds outdated and conflicting instructions.
- Leave maintainer notes in block HTML comments (`<!-- ... -->`): they are stripped before reaching Claude.

For a skill or a subagent, the `description` is the trigger: say what it does and when to use it, with the phrases a
user would actually type, key use case first. See `references/skills-and-agents.md`.

## Step 4: verify

1. Re-run the audit script: no new findings.
2. Start a fresh session (resumed sessions carry stale context) and try a prompt that should trigger the new rule,
   skill or agent, and one that should not.
3. For hooks: trigger the event and check the exit code and output (see `references/hooks-and-permissions.md`).
4. For a plugin: `claude --plugin-dir ./my-plugin`, then `/reload-plugins` after edits.

## Working sessions well

- **Plan first** for changes over ~5 files or architectural work (plan mode, read-only). Go direct for a one-file
  bug with a clear error.
- **Context hygiene.** `/compact <what to keep>`: always add instructions, a bare compact can drop the detail you
  need. Delegate noisy exploration to a subagent. `/rewind` restores code and/or conversation to a checkpoint.
- **Stale sessions.** Resume and fork replay the old tool results; they don't re-read files. If files changed,
  start fresh and paste a short summary that says what changed and needs re-checking. `/compact` doesn't fix
  staleness.
- **Parallel agents** on the same repo: one git worktree each, never two agents editing the same checkout.
- **Unattended work** (auto mode, overnight, CI): review the diff, not the summary; make tests a gate (Stop hook)
  instead of a promise; get a second opinion from a fresh session with no memory of the work.
- Prefer the dedicated Write/Edit tools over `echo > file` in Bash: no quoting hazards, and the diff is shown.
