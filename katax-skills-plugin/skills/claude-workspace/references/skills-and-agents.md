# Skills, subagents and plugins

## Skills

Skills are request-driven knowledge: they add context to the **current** conversation when a task needs it.

- Locations: `~/.claude/skills/<name>/SKILL.md` (personal), `.claude/skills/<name>/SKILL.md` (project),
  `<plugin>/skills/<name>/SKILL.md` (plugin, invoked as `/plugin:name`). Same name: enterprise > personal > project;
  plugin skills are namespaced so they never clash.
- Only `name` + `description` are in context every turn. The body loads when invoked and then stays in the
  conversation (after compaction the first ~5k tokens of each recent skill are re-attached).
- `.claude/commands/*.md` still work but skills replace them; only skills support supporting files.

### Frontmatter that matters

```yaml
---
name: pr-review
description: Reviews a pull request for correctness and project conventions. Use when reviewing a PR, a diff or a
  branch, or when the user asks "is this ready to merge".
argument-hint: '[pr-number or branch]'
allowed-tools: Read, Grep, Bash(git diff *)
context: fork            # run in a forked subagent; its long output stays out of the main chat
disable-model-invocation: false   # true = only the user can invoke it (and its description leaves context)
paths: ["src/**/*.ts"]   # optional: activate for matching files
---
```

Other fields: `when_to_use` (appended to description), `arguments` (named `$name` args), `disallowed-tools`,
`model`, `effort`, `agent` (subagent type with `context: fork`), `hooks`, `user-invocable: false` (hide from `/`).
Outside Claude Code (claude.ai upload, Skills API) only `name`, `description`, `license`, `compatibility`,
`metadata`, `allowed-tools` are accepted; other keys fail the upload.

Substitutions in the body: `$ARGUMENTS`, `$0`/`$1`, `${CLAUDE_SKILL_DIR}`, `${CLAUDE_PROJECT_DIR}`,
`${CLAUDE_PLUGIN_ROOT}` (plugin skills).

### The description is the trigger

- `description` + `when_to_use` are truncated at **1,536 characters**. Key use case first.
- Say what it does **and** when to use it, with the words users actually type, including indirect ones
  ("even if they only say 'add tests'").
- Third person, concrete nouns. No "helps with various tasks".
- Too broad and it fires everywhere; too narrow and it never fires. Test with one prompt that should trigger and one
  that shouldn't.

### Progressive disclosure

```
my-skill/
├── SKILL.md          overview + steps + when to read each file (< 500 lines)
├── references/       deep docs, loaded only when SKILL.md says so
├── scripts/          executed, not read: deterministic checks, generators
└── assets/           templates, examples to copy
```

- Link every reference from SKILL.md with *when* to read it ("for OAuth details, read `references/oauth.md`").
  An unlinked file is never found.
- Tell Claude to **run** scripts, not read them: `node "${CLAUDE_SKILL_DIR}/scripts/check.mjs" .`. The output costs
  context, the source doesn't.
- Conventions that always apply go in CLAUDE.md; the procedure for one kind of task goes in the skill. Don't mix.

## Subagents

A subagent runs in its **own context window** with its own system prompt and tools, and returns only its final
message. Use them for isolation, not just specialization.

Use when:
- The intermediate work is big and the result is small (research, codebase search, log analysis, review).
- The task needs a fresh perspective or different tools/permissions/model.
- Independent subtasks can fan out in parallel.

Don't use when: the work is iterative with the user, a quick targeted edit, or a pipeline where every step needs the
full context of the previous one.

```markdown
---
name: code-reviewer
description: Reviews recently changed code for bugs and security issues. Use proactively after a feature is
  implemented or when the user asks for a review.
tools: Read, Grep, Glob, Bash
model: sonnet
---

You review code changes. Read the diff (`git diff`), then the touched files.

Report findings only, most severe first, one per line:
`path:line: severity: problem. fix.`
If you can't finish (missing access, unclear scope), say what blocked you and what you checked.
```

Design rules:
- **Tools allowlist is enforcement.** A tool not listed doesn't exist for the agent. "Don't use X" in the prompt is
  only a request. A small, role-relevant tool set also makes tool choice more accurate.
- **Define the output format.** The parent only sees the final message; make it structured and small.
- **Report obstacles explicitly.** Failures never propagate on their own: the final message must say what failed,
  what was tried and any partial result.
- **The description shapes delegation.** "Use proactively" encourages automatic use. Keep descriptions short: they
  are all in context.
- Other fields: `disallowedTools`, `permissionMode`, `maxTurns`, `effort`, `isolation: worktree`, `skills`,
  `mcpServers`, `hooks`, `memory`, `color`.
- Locations by priority: managed > `--agents` flag > `.claude/agents/` > `~/.claude/agents/` > plugin `agents/`.
- Subagents can spawn subagents (3 levels by default). The coordinator schedules: sequential when each step needs
  the previous result, parallel when independent.

## Plugins

A plugin packages skills, agents, hooks, MCP servers and commands for sharing.

```
my-plugin/
├── .claude-plugin/plugin.json   only the manifest goes here
├── skills/<name>/SKILL.md
├── agents/<name>.md
├── commands/<name>.md
├── hooks/hooks.json
└── .mcp.json
```

```json
{ "name": "my-plugin", "version": "1.0.0", "description": "...", "author": { "name": "..." } }
```

- `name` namespaces everything (`/my-plugin:skill`). Bump `version` on every release.
- Reference bundled files with `${CLAUDE_PLUGIN_ROOT}`; persistent data with `${CLAUDE_PLUGIN_DATA}`.
- Test: `claude --plugin-dir ./my-plugin`, `/reload-plugins` after edits. Distribute through a marketplace repo
  (`/plugin marketplace add org/repo`, `/plugin install name@marketplace`).
- **Read a plugin before installing it**: its hooks run commands on your machine and can call external endpoints.
