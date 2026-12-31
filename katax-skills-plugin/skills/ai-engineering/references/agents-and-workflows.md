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
  exceeds one context window.

## Sessions and state

- Resuming a conversation replays old tool results; it doesn't re-read the world. If the data changed, start fresh
  with a structured summary that marks what changed and must be re-checked.
- Summarizing doesn't correct stale or wrong context; it only shrinks it.
- Keep durable state (facts, progress, decisions) in files or a store the agent re-reads, not only in the transcript.
