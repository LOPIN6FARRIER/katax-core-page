# Hooks, permissions, MCP config and CI

## Hooks

Hooks are event-driven and deterministic: code runs on every matching event, whatever the model decides. Use them
for what must always or never happen. There are ~35 events; the ones that matter most:

| Event | Use |
| :- | :- |
| `PreToolUse` | block, approve, ask or rewrite a tool call before it runs |
| `PostToolUse` | lint/typecheck after each edit, normalize tool output, inject feedback |
| `Stop` / `SubagentStop` | "you're not done": run tests before the turn may end |
| `UserPromptSubmit` | validate or enrich a prompt |
| `SessionStart` | prime the environment (context, env checks) |
| `PreCompact` / `PostCompact` | preserve or restore what compaction would drop |

```json
{
  "hooks": {
    "PostToolUse": [
      { "matcher": "Write|Edit", "hooks": [
        { "type": "command", "command": "node \"${CLAUDE_PROJECT_DIR}/scripts/check.mjs\"", "timeout": 30 }
      ] }
    ]
  }
}
```

Hooks live in `settings.json` (`hooks` key), in a plugin's `hooks/hooks.json`, or in skill/agent frontmatter.
Types: `command`, `http`, `mcp_tool`, `prompt` (single model decision), `agent` (experimental verifier).

### Matchers

`Edit|Write` = exact names. Any other character makes it a regex: `mcp__github__.*` for every tool of a server.
`if: "Bash(git *)"` narrows with permission-rule syntax (best effort; enforce with permissions).

### Exit codes and output

| Exit | Meaning |
| :- | :- |
| 0 | success; stdout parsed as JSON if it is one object |
| 2 | blocking error: stderr is the reason. PreToolUse blocks the call; Stop keeps Claude working; UserPromptSubmit blocks the prompt; PostToolUse can't undo (tool already ran) but shows stderr to Claude |
| other | non-blocking error; the action proceeds unless the hook sets `"onFailure": "block"`. A Stop hook that exits 1 (what most test runners return) is treated as broken, and Claude finishes: wrap the check and exit 2 |

Commands, HTTP and MCP hooks time out after 10 minutes by default; set `timeout` (seconds) or move slow checks to CI.
Hooks run outside the sandbox. The full Stop-hook gate is in `verification-and-review.md`.

PreToolUse JSON:

```json
{ "hookSpecificOutput": {
    "hookEventName": "PreToolUse",
    "permissionDecision": "deny",
    "permissionDecisionReason": "Refunds over $500 go to a human",
    "updatedInput": { "command": "..." } } }
```

- `permissionDecision`: `allow`, `deny`, `ask`, `defer` (`defer` only in `-p` mode). Several hooks: deny > defer >
  ask > allow.
- `allow` does **not** bypass deny/ask permission rules; those are still evaluated.
- `updatedInput` **replaces the whole input object**: echo back the fields you don't change. Use it to rewrite
  instead of block (redact a secret from a command and let it run).
- PostToolUse `hookSpecificOutput.additionalContext` is inserted next to the tool result (max 10,000 chars).
- Stop: `{"decision": "block", "reason": "tests failing: ..."}` with exit 0 keeps the turn going. Guard against
  infinite loops: check the `stop_hook_active` input field and let it stop the second time.
- Print only the JSON to stdout; shell profile noise breaks parsing.

### Hook design

- **Gates, not promises.** Stop hook runs the tests; PostToolUse lints and typechecks each edit.
- **Precondition gates**: a check that decides if a tool may run *now* (no refund before the customer is verified).
- **Normalize at the boundary**: PostToolUse turns raw payloads (unix timestamps, status ints, debug fields) into one
  canonical shape every agent reads.
- **Avoid deadlocks**: a PreToolUse that blocks *all* edits until tests pass means the code can never be fixed.
  Block the end of the turn (Stop), not the fix.
- Keep hooks fast and scoped (exit early outside the projects they apply to). Quote path placeholders, or use exec
  form with `args`.

## Permission modes

| Mode | Behavior | Use for |
| :- | :- | :- |
| `default` (manual) | reads free, other actions prompt | unfamiliar code, sensitive repos |
| `acceptEdits` | file edits and basic fs commands auto-approved in working dirs | iterating on code you review |
| `plan` | explore and propose; edits blocked until approved | scoping big changes |
| `auto` | a classifier reviews each action and blocks risky ones | long tasks where you trust the direction |
| `dontAsk` | anything that would prompt is denied; pre-approved tools run | unattended jobs, CI, overnight |
| `bypassPermissions` | almost no checks | isolated containers/VMs only, non-root |

Auto mode is the default for interactive work. It blocks things like force push, `git reset --hard`, prod deploys
and migrations, `curl | bash`, sending secrets out, destroying files. It judges **intent, not correctness**: a
broken auth change isn't dangerous, so it passes. Pair it with a test hook. It pauses after 3 blocks in a row or 20
in total. Tuning (`autoMode` settings, stale allow rules), deny rules and the sandbox are in `long-runs-and-cost.md`.

Permission rules in settings (`permissions.allow` / `deny` / `ask`, `defaultMode`):

```json
{ "permissions": {
    "allow": ["Bash(pnpm test *)", "Bash(git diff *)"],
    "deny":  ["Bash(git push --force *)", "Read(./.env)", "Edit(migrations/applied/**)"] } }
```

A deny rule survives compaction; "don't push" said in chat may not.

## settings.json scopes

`~/.claude/settings.json` (user), `.claude/settings.json` (project, committed), `.claude/settings.local.json`
(personal, gitignored), managed settings (org, wins). Env vars go under `"env"`. Never commit tokens: keep them in
`settings.local.json`, the OS env or a secret manager.

## MCP servers

| Scope | Where | Use |
| :- | :- | :- |
| local | per checkout (default of `claude mcp add`) | personal experiments; not shared |
| project | `.mcp.json`, committed | the team's source of truth; each user approves on first use |
| user | user config | personal servers for every project |

```json
{ "mcpServers": {
    "github": { "type": "http", "url": "https://api.example.com/mcp",
                "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" } } } }
```

Secrets always as `${ENV_VAR}`, never literal. Don't ship per-machine `claude mcp add` scripts; commit `.mcp.json`.
Fewer, well-described tools beat many overlapping ones (see the `ai-engineering` skill).

## Headless and CI

```bash
claude -p "List exported functions in src/core" \
  --output-format json \
  --json-schema '{"type":"object","properties":{"functions":{"type":"array","items":{"type":"string"}}},"required":["functions"]}' \
  --permission-mode dontAsk --allowedTools "Read" "Grep" \
  --max-turns 10 | jq '.structured_output.functions'
```

- `-p` prints and exits; plain `claude "..."` waits for input forever in CI.
- Ask for JSON findings (`{file, line, severity, fix}`) so they can become inline PR comments; dedupe by
  `(file, line)` against the previous run so re-runs only post new issues.
- `--max-turns` is a safety net sized from normal runs plus headroom; hitting it means something went wrong.
- Multi-step automation: capture the session id and `--resume` it.
- GitHub: `/install-github-app`, action `anthropics/claude-code-action@v1` (`anthropic_api_key`, `prompt`,
  `trigger_phrase` default `@claude`, `claude_args`). Without `prompt` it waits for the trigger phrase.
- Scheduled cloud runs: routines (`/schedule`); at most hourly, each run starts from a fresh clone.
- Review in passes for big PRs: one pass per file plus one integration pass.

## Reviewing unattended work

1. Read the diff (`git diff`, `/code-review`), not Claude's summary.
2. Tests and typecheck are hooks, not instructions.
3. A fresh session reviews the change cold, without the original reasoning.
