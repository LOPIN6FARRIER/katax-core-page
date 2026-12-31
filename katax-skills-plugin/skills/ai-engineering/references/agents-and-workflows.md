# Agents and workflows

## Workflow or agent?

- **Workflow**: you know the steps in advance; code calls the model in a fixed sequence. Predictable, cheap, easy to
  test. Default to this.
- **Agent**: the model decides the steps and tools in a loop. Use it only when the path depends on the input and you
  can't list it beforehand. It's more flexible, and costs more, takes longer and is harder to test.

## Workflow patterns

| Pattern | Shape | Use when |
| :- | :- | :- |
| Prompt chaining | step 1 → check → step 2 → ... | the task splits into fixed stages; add gates between them |
| Routing | classify → send to a dedicated prompt/pipeline | input types need different handling (refund vs. tech support) |
| Parallelization | fixed subtasks at once → aggregate | independent checks or voting (several reviewers, several samples) |
| Orchestrator-workers | the model decides the subtasks → workers → synthesize | the subtasks depend on the input (which files to change) |
| Evaluator-optimizer | generate → critique → revise | clear criteria exist and iteration measurably helps |

Parallelization uses fixed subtasks chosen in advance; orchestrator-workers chooses them dynamically.

## Dynamic workflows: patterns for big tasks

Code (or the model, writing a script) spawns focused subagents and holds the control flow. They counter three
failure modes of long single-agent runs: **laziness** (stopping at 35 of 50 items; fan-out forces coverage),
**self-preference** (a model grading its own work; use a separate verifier with fresh context) and **goal drift**
(constraints lost across turns and compactions; each subagent gets one narrow goal).

| Pattern | How |
| :- | :- |
| Classify-and-act | a classifier routes each item to the right agent or behavior |
| Fan-out-and-synthesize | one agent per unit with clean context, structured outputs, then a synthesis barrier |
| Adversarial verification | every output gets a separate agent that tries to refute it against a rubric |
| Generate-and-filter | many candidates, filter by rubric or tests, dedupe |
| Tournament | N attempts with different approaches, pairwise judges until one wins |
| Loop until done | keep spawning until a stop condition (no new findings), not a fixed number of passes |

They compose (fan-out, then adversarial verification of each result). Uses: migrations (one unit per subagent in its
own worktree, then a reviewer), deep research and claim-by-claim verification, ranking 1,000+ items (pairwise
comparisons in a tournament: comparative judgment beats absolute scores), one verifier per rule plus a skeptic for
false positives, root cause from disjoint evidence sources with verifier/refuter panels, triage at scale.

- Name the pattern and give the rubric in the prompt; judges need explicit criteria.
- Set isolation and resource limits for parallel code changes; cap the token budget.
- Not for routine tasks: parallelism and specialization must pay for their coordination cost.

## Model routing

- Small models: classification, routing, tagging, extraction, and subagents that search, read logs or summarize.
  Not long agentic loops or judgment calls.
- Mid tier: well-scoped coding and agent tasks with a clear spec and a check.
- Upper tiers: complex or long work, leading many subagents, architecture, deep research, long unattended runs.
- When quality falls short: self-verification first, then effort one level up, then one model up.
- Patterns: subagents on smaller models for cheap verifiable side tasks; orchestrator plus cheaper parallel workers
  for work bigger than one context (not for one chain of dependent steps); an advisor that a cheap executor consults
  only when needed (measure the consult rate); **code-based routing** when the rule is simple.
- Test candidates on real tasks with automatic outcome checks, at 2 to 3 effort levels each, in separate sessions;
  plot score against cost per completed task; keep a multi-model setup only if it beats every single-model option.

## The agentic loop

```python
messages = [{"role": "user", "content": task}]
while True:
    resp = client.messages.create(model=MODEL, max_tokens=4096, system=SYSTEM, tools=TOOLS, messages=messages)
    messages.append({"role": "assistant", "content": resp.content})
    if resp.stop_reason == "end_turn":
        return final_text(resp)
    if resp.stop_reason == "max_tokens":
        raise RuntimeError("response cut off")          # surface it; don't continue silently
    if resp.stop_reason == "tool_use":
        results = []
        for block in resp.content:
            if block.type == "tool_use":                  # run ALL calls of this turn
                out = run_tool(block.name, block.input)   # returns structured errors, never raises
                results.append({"type": "tool_result", "tool_use_id": block.id, "content": out})
        messages.append({"role": "user", "content": results})
        continue
    raise RuntimeError(f"unexpected stop_reason {resp.stop_reason}")
```

Anti-patterns:
- **Fixed iteration count as the stop condition** (`for _ in range(10)`). Loop on `stop_reason`; keep a separate
  turn cap only as a safety net, sized from normal runs plus headroom, and treat hitting it as a failure.
- **Parsing the text** for "done" / "complete". Only `stop_reason` tells you.
- **Missing tool results**: every `tool_use` needs its `tool_result` in the next user message, or the API rejects it.
- Running only the first of several tool calls in a turn.

A dedicated `submit_result` tool with a schema is a clean way to end a run with a structured final decision.

## Enforcement points

A prompt saying "verify the customer first" raises compliance; these make it deterministic:

1. **Tools allowlist**: what the agent can call at all.
2. **Precondition gate**: code that decides whether a tool may run *now* (no `process_refund` before `verify_customer`
   succeeded in this session).
3. **Pre-tool check**: inspect the arguments and approve, block or redirect (refunds over $500 go to a human queue).
4. **Post-tool normalization**: clean raw payloads into one canonical shape before the model reasons over them.
5. **Structured handoff**: an escalation is a JSON object with fixed keys (customer_id, issue, actions_taken,
   reason, facts), not a free-text summary, so the next system can route it.

Don't build a gate that makes progress impossible (blocking every edit until tests pass means nothing can be fixed).
Gate the *end* (submit, merge, finish), not the work.

## Harness design: remove what newer models don't need

Structure that helped older models becomes cost or a ceiling. Measured examples: a "double-check" ritual that forced
a repeat lookup (+23% cost, no accuracy gain), a reviewer on every tool call (+89%), mandatory delegation of
fact-finding to a specialist (+55%, duplicated lookups), "be extra careful on every ticket" (+11%). One harness cut
80% of its system prompt with no loss.

Remove: verification rituals and per-step reviewers (keep one completion check on the final output), scripted
reasoning scaffolds and think tools (use thinking/effort), prescribed steps where the outcome matters more than the
process, overlapping single-purpose tools, mandatory delegation and fixed org-chart roles, boosters, rules written
for older models.

Keep or add: the goal with its reasons and completion criteria; steps only where order or completeness matters;
rules with when and why; hard limits as backstops; human approvals where needed; **real budgets shown to the
model** (token and time limits it must plan around: an undersized budget cut late-shift resolution from 100% to 41%);
whether to finish fast or use the resources; a tool to report problems; the stop types to avoid if it stops early.

Audit the prompts and harness after every model change, and measure before and after.

## Subagents and multi-agent systems

- Use a subagent when the **intermediate work is large and the result is small**: research, search, log analysis,
  review. The noise stays in its context; the parent gets a summary.
- **Hub and spoke**: a subagent returns only its final message. The parent never sees its reasoning or tool calls,
  so the final message must carry failures explicitly: what failed, what was tried, partial results, alternatives.
- **Sequential** when each step needs the previous result; **parallel** fan-out when subtasks are independent, then
  synthesize.
- Give each subagent a narrow role, only the tools it needs, a clear output format and a definition of done.
- The coordinator passes each worker everything it needs explicitly: workers don't share memory.
- Multi-agent costs several times the tokens of a single agent. Use it when the work really parallelizes or
  exceeds one context window. A single agent with skills for context management often beats a predefined team.
- Tell the agent when delegating is worthwhile and let it decide; split by the context each part needs.
- Require evidence in every report and check it before accepting ("check its evidence before you accept it").
- **Quarantine pattern** for untrusted input: reader agents with read-only, no-privilege tools emit structured
  summaries; a separate privileged actor acts only on those summaries.

## Multi-agent teams at scale

- One lead owns the plan and assignments; helpers do the work, claim free tasks themselves instead of waiting, and
  split tasks that are too big into subtasks with explicit dependencies.
- Coordinate through shared state (a few database tables, Git), not direct agent-to-agent messages, so every
  interaction is recorded and mediated. Claim work atomically:

```sql
UPDATE subtasks SET owner = :agent_id, claimed_at = now()
WHERE id = (SELECT id FROM subtasks WHERE owner IS NULL AND status = 'open'
            ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED)
RETURNING id;
```

- Units independently buildable (one file per unit) so agents never edit the same files.
- Each agent writes only its own scope (its branch; a merge job owns main and refuses conflicts); a shared
  unprivileged DB role with statement time and size limits; identity attached outside the sandbox so agents can't
  impersonate each other; no credentials or harness code reachable from the sandbox.
- One VM or sandbox per agent (a shared machine broke down around 100 agents), outbound network only through a
  logging gateway, unprivileged user.
- An **objective checker** as the gate (tests, a proof checker, a grader on merge).
- Monitor in two layers: a real-time classifier on each action that fails closed, and an offline reviewer across
  agents. Keep an action-only monitor too, so a persuasive rationale can't talk it into allowing harm. Audit logs
  live outside the sandboxes.
- Re-test "infeasible" verdicts: agents underestimate what the team can do. Rebalance idle agents to the hardest
  open work. Save state so the run can restart.

## Sessions and state

- Resuming a conversation replays old tool results; it doesn't re-read the world. If the data changed, start fresh
  with a structured summary that marks what changed and must be re-checked.
- Summarizing doesn't correct stale or wrong context; it only shrinks it.
- Keep durable state (facts, progress, decisions) in files or a store the agent re-reads, not only in the transcript.
- For agents that run on a schedule with nobody watching (bookmarks, confirmed writes, read-only preferences,
  budget caps), read `automations.md`.
