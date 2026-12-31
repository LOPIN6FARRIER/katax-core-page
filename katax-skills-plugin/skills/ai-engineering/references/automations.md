# Unattended agent automations

Agents that run on a schedule or a trigger with nobody watching: daily briefs, triage bots, sync jobs, reports,
nightly maintenance. Each run starts fresh, with no memory of the previous one, and no human approves anything. So
correctness has to come from the design: state, verification and limits.

Source: "Building Effective Agent Automations" (claude.dev blog, Oct 2026). For Claude Managed Agents syntax
(`agent.md`, `deployment.md`, vaults, memory stores, `ant apply`), use the `claude-api` skill.

## The six parts

| Part | What it is | Rule |
| :- | :- | :- |
| Sources | named places the agent reads | read-only credentials |
| Destination | the one place it may write | exactly one, narrowly scoped |
| Agent | model, tools, numbered run steps | disable every tool it doesn't need |
| Schedule | cron + time zone + first message | each trigger is a fresh session |
| Memory | preferences (read-only) + state (read-write) | re-read every run |
| Guardrails | network allowlist, budget cap, least privilege | assume the input can steer the agent |

## Principles

### 1. Read from a bookmark, not a fixed window

"Read the last 24 hours" leaves gaps when a run is late and repeats items when it's early. Keep one bookmark per
source (timestamp or ID of the newest item read) in the state store, and read everything since it. The window
adapts to however long it has been.

### 2. A failed read is "unreadable", never "nothing new"

A down server or an expired token makes a source silently disappear, and the output looks like a quiet day. Rules
for the run steps:
1. Keep the failed source's bookmark where it is (so the next run catches up).
2. Produce the output from the other sources.
3. Say what was unreadable in the output itself ("pull requests unavailable this run").

Same idea as "timeout ≠ empty result" (`tools-and-mcp.md`), applied to a whole source.

### 3. Re-verify every item right before acting

State read at the start of the run can be stale by the time you post. Just before writing, re-check each item at its
live source:
- resolved since → drop it;
- changed → fix the line;
- can't confirm → drop it and log the cut.

Assert or drop; never hedge a status. Copy links from the source's own link field, never build them by hand. One
stale "still waiting on you" costs more trust than ten missing items.

### 4. A write counts only when the destination confirms it

- Recording a post that never landed advances bookmarks and loses items. Re-posting when unsure creates duplicates.
- **Dedupe first**: search the destination for today's identifier (a title, an idempotency key); skip if it exists.
- **Sent = confirmed**: only an explicit success response (e.g. `"ok": true` plus a message ID) counts.
- **Advance state after confirmation**: update bookmarks and the ledger only then.
- **Unclear result**: mark the run "maybe posted" and change nothing else; the next run's dedupe resolves it.
- Keep a run record: "posting" before the write, then "posted <id>" or "maybe posted".

### 5. Preferences live outside the prompt, read-only to the agent

- Don't bake a copy of the user's preferences into the prompt: it keeps applying rules they already changed.
- Store them where the agent can read but not write; re-read them every run.
- If they can't be read, **stop and say so**. Don't run on defaults.
- The agent may *propose* preference changes in its own state store; a human applies them.

### 6. Least privilege and a spending cap

- Read-only tokens for every source; one write target; network allowlist; secrets in a vault, never in the sandbox
  or the prompt (the platform injects them on the way out, for allowed hosts only).
- Scheduled runs have no one to approve tool calls, so the tools you pre-approve must be safe to run unattended
  (read-only MCP, scoped write).
- Text the agent reads (messages, issues, emails) can contain instructions. Limit what a steered agent could do:
  it may still change the content of the output, but it must not be able to write elsewhere or change its own rules.
  Its own notes between runs are also a channel for planted text.
- Budget: start at **3 to 5× the cost of a normal run**, then tighten with real numbers. A run that hits the cap
  pauses, and a cap set too low looks like a quiet run, which is the same silent failure as principle 2.

## State the agent keeps

| File | Contents |
| :- | :- |
| `bookmarks.json` | one cursor per source: `{"slack": "2026-09-14T13:02:11Z", "github": 481}` |
| `ledger.md` | one line per reported item: date, source, stable ID, last known status |
| `runs/<date>.md` | what was read, what failed, what was cut and why, the write result |
| `notes.md` | source quirks learned ("this API returns only the newest 50 items") |
| `proposals.md` | suggested preference changes for the human |

Use stable IDs (message timestamps, PR numbers), not titles. With the ledger, an open item that was already
reported is carried as one short line ("still waiting, day 3") instead of being re-reported, a closed item is
dropped, and a retired topic is never brought back.

Two failure modes of stale memory to design against: reporting something as still open after it was resolved
(fixed by principle 3), and dropping an open item because it was "already reported" (fixed by the ledger's status).

## Output rules

- An item earns a line only if the reader would act on it today or it changes a decision they're about to make.
  When unsure, leave it out. Some days the right output is nothing.
- A count ("12 open reviews") isn't an item; link the ones that are blocked.
- A stable, dated identifier for each edition ("Daily brief, Tue Sep 15"): it's also the dedupe key.

## Time zones

The scheduler fires in one zone; the agent computes "today" and "yesterday" in server time unless told otherwise.
Set the schedule's time zone **and** state the reader's zone in the run message ("work out every date in
America/New_York").

## Run steps template

```markdown
1. Read preferences. If unreadable, stop and report it.
2. Read state: bookmarks, ledger, last run record (finish or reconcile a "maybe posted" run first).
3. For each source, read everything since its bookmark. On failure: keep the bookmark, note the source as unreadable.
4. Decide what earns a line (brevity rule); carry open ledger items, drop closed ones.
5. Verify each item at its live source; drop or fix; log cuts.
6. Dedupe: if today's edition already exists at the destination, stop.
7. Write. Record "posting", then the confirmed ID, or "maybe posted".
8. Only after confirmation: advance bookmarks, update the ledger, write the run record.
```

## Testing

- Trigger a run manually instead of waiting for the schedule.
- Break things on purpose: revoke one source's token, make the destination fail, run twice in a row, run after a
  long gap, edit a preference between runs. Check each one against the principles above.
- Compare cost per run with the cap after a week, and tighten it.
