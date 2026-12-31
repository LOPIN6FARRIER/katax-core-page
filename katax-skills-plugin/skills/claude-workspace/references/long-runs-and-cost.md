# Long runs, parallel work and cost

## Effort

Effort sets how much independent judgment and verification Claude applies; it isn't only speed.

| Level | Use for |
| :- | :- |
| low | brainstorming, sketches, quick edits, anything you steer turn by turn; tasks you can check quickly |
| medium | everyday feature work (the usual default) |
| high | bugs in existing code, likely edge cases, work where verification matters |
| xhigh / max | hard problems run end to end without you (build and verify an app, hunt vulnerabilities) |

- Switch with `/effort`. Effort levels don't map across models: retest after a model change.
- In the loop: low effort plus a clarifying question often beats high effort. Unattended: higher effort resolves
  ambiguity better instead of guessing.
- Effort doesn't fix a wrong approach. If Claude is solving the wrong problem, improve the spec.
- Escalation order when quality falls short: (1) give it a way to verify its work, (2) raise effort one level,
  (3) move up one model.
- Don't write "think hard" or "think step by step" in prompts or CLAUDE.md; use effort.

## Auto mode

- A classifier reviews each action except reading and editing project files; it blocks risky ones (force push,
  `git reset --hard`, prod deploys and migrations, `curl | bash`, secrets leaving). It judges intent, not
  correctness, so pair it with tests. It falls back to asking after 3 blocks in a row or 20 total.
- **Remove stale allow rules** (from "don't ask again"): specific rules bypass the classifier, and
  `Bash(git push *)` also matches `git push --force`.
- Tell it what you trust, in **user** settings (applies to all projects), always keeping `"$defaults"` or your list
  replaces the built-in rules:

```json
{ "autoMode": {
    "environment": ["$defaults", "Source control: the acme org on GitHub and every repo under it"],
    "allow":       ["$defaults", "Deploying acme/web to staging is fine, it resets nightly"],
    "soft_deny":   ["$defaults", "Deploying acme/web to production needs an explicit request"],
    "hard_deny":   ["$defaults", "Never send our code to third-party review services"] } }
```

- `/auto-mode-setup` drafts it, `claude auto-mode critique` flags ambiguous rules, `claude auto-mode defaults` shows
  the built-ins. `autoMode.classifyAllShell: true` sends every shell command to the classifier.
- Still review high-stakes changes (production infrastructure) yourself.

## Deny rules and sandbox

Deny rules are checked before the classifier. Use them for what can't be undone (commit to the repo):

```json
{ "permissions": { "deny": [
  "Read(/.env)", "Read(.env)", "Read(/.env.production)",
  "Bash(git * --hard*)", "Bash(git checkout -- *)", "Bash(git stash drop *)", "Bash(git clean *)",
  "Bash(git restore *)", "Bash(gh pr merge *)", "Bash(gh api *merge*)",
  "Edit(/.claude/hooks/**)", "Edit(/.claude/settings*.json)", "Edit(/scripts/check.sh)" ] } }
```

- Personal settings: `Read(~/.ssh/**)`, `Read(~/.aws/**)`.
- Bash rules match **command text** only: `sh -c '...'`, `grep -r`, `source .env` or a script get around them.
  `/rewind` undoes file edits, not shell side effects. Start Claude from the repo root (settings are read from
  there).
- **Sandbox** (`/sandbox`) enforces limits at the OS level for everything a command spawns (a `npm test` can run
  dependency code that reads `.env`):

```json
{ "sandbox": { "enabled": true, "autoAllowBashIfSandboxed": false, "allowUnsandboxedCommands": false,
               "failIfUnavailable": true, "credentials": { "envVars": [{ "name": "MY_TOKEN", "mode": "deny" }] },
               "network": { "allowedDomains": ["registry.npmjs.org"] } } }
```

  Not a full security boundary; a cloned repo's `.claude/settings.json` can loosen it, so read it before starting
  Claude there. Linux/WSL2 need `bubblewrap` and `socat`; native Windows has no sandbox.

## Cloud sessions

Each one gets a fresh repo clone on its own VM, keeps running with your laptop closed, and has none of your `.env`
or SSH keys. Use for unattended multi-hour work, parallel file-separated tasks, long proof loops (run a flaky suite
200×, bisect), and code you don't fully trust. Stay local when the task needs your machine (real local data, VPN,
GPU, simulators) or tight visual feedback.

- `claude --cloud "..."`; push your branch first (it clones from GitHub). Commit `CLAUDE.md`, `.claude/`,
  `.mcp.json`: `~/.claude` doesn't reach the VM, so say in the prompt anything that lives outside the repo.
- **Setup script** (root, cached, under ~5 min, must exit 0) for machine installs; **SessionStart hook** for project
  bootstrap (`npm install`), so it runs locally and in the cloud; start services per session (the cache stores files,
  not processes). `CLAUDE_CODE_REMOTE=true` marks cloud runs.
- Network: the narrowest level that works (None / Trusted / Custom / Full). Real API keys as network secrets
  (injected outside the VM, scoped to hosts); environment variables hold test values only, since Claude can read them.
- Name the command that proves done ("run the suite 30 times in a row"); commit as you go (idle VMs are reclaimed).

## Orchestration

- One coordinator session that proposes threads for approval, then starts them (Projects, or `claude --cloud` per
  task): "Run three at a time at most, never two that touch the same files. If one reports back without check
  output, send it back."
- Thread instructions state: what done means and which check proves it, what's off limits, when to stop and ask,
  what needs approval (deploys, messages, anything leaving the repo), and to open a PR with the check output.
- Threads don't inherit local deny rules and hooks, so CI must catch what they would have.
- **Dynamic workflows** (ask for a workflow, or say `ultracode`): Claude writes a script that spawns subagents with
  `agent()`, `parallel()`, `pipeline()`. Worth it for big, high-value tasks (migrations, deep research, deep
  verification, triage at scale); not for routine coding. Save good ones (`s` in the panel) and share them as
  `*.workflow.js` templates inside a skill. Patterns are in the `ai-engineering` skill (`agents-and-workflows.md`).
- Recurring work: `/loop` (interval in session), `/schedule` (cloud routines), `/goal` (completion condition).

## Cost and cache hygiene

Cost per task is driven by **turns** (every turn resends the conversation), **cache hit rate** (cached reads are
~1/20 of fresh input) and **output tokens** (including thinking, ~5× input price).

- Keep the cache warm: set up MCP servers, model and fast mode at session start. Switching models, connecting or
  disconnecting MCP servers, or long pauses rebuild the cache.
- Need a different model for a side task? Use a subagent with its own `model:`, not `/model` mid-session.
- Route lookups (search, logs, test output) to cheaper subagents (`model: haiku` / `sonnet`, or
  `CLAUDE_CODE_SUBAGENT_MODEL`); keep edits and judgment on the main model.
- Trim standing context: CLAUDE.md under ~200 lines, disable unused MCP servers (`/mcp`): everything loaded at start
  is resent every turn.
- Give it a way to verify: one test run costs one turn; a missed bug costs a retry.
- Agent teams cost several times a normal session; keep them small and shut teammates down when done.
- Measure with `/usage` at the end of a task: cache share should be high, output should match the size of the change,
  and total input many times the conversation size means it looped.
- Batch API (half price) for non-interactive bulk work.

## Mods

A mod is a JS/TS module shipped inside a plugin that runs in the session: live UI, state across events, rewriting or
answering tool calls, custom panes and commands. Middleware chain: observe (`await next(e)`), rewrite
(`next({...e})`), answer (`return { deny }`). Use settings hooks for stateless per-event scripts, permission rules
for hard blocks; a text-matching guard in a mod can be bypassed and isn't a permission system. Mods run with
Claude Code's access on your machine: read the source before installing. Build with
`claude --plugin-dir ./my-mod` (hot reload), `claude plugin validate`, `claude plugin test`.
