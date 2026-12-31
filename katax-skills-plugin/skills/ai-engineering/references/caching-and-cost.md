# Prompt caching and cost

## What a task costs

- **Turns**: every turn resends the whole conversation, so the number of turns matters more than the per-token
  price.
- **Cache hit rate**: cached reads cost a fraction of fresh input (about a tenth or less). A long session at 90%+
  hits costs several times less than one with none.
- **Output tokens**, thinking included: several times the input price.
- **Model**: sets the price of every token; biggest effect on long, cache-heavy or reasoning-heavy work.

Compare **cost per completed task**: a pricier model at lower effort can finish in fewer tokens than a cheaper one
at higher effort, and a retry can cost more than the saving. A few hard tasks often dominate spend, so price the
hard tail too.

## Caching is prefix matching

The cache covers everything from the start of the request up to each breakpoint. Any byte that differs in the
prefix invalidates everything after it.

Order from most to least stable:
1. Tools and static system prompt (shared by all sessions)
2. Project memory / long reference documents
3. Session context (environment, config)
4. Conversation messages (grow each turn)

Known cache breakers:
- A timestamp or per-request value in the system prompt.
- Non-deterministic ordering of tools, sections, JSON keys or parameters.
- Adding, removing or changing tools mid-session (including the list of agents a tool can call).
- Switching models mid-session (each model has its own cache). Changing top-level effort between requests can
  also invalidate it on some platforms.
- Editing earlier messages (also breaks thinking blocks, which must be sent back unchanged).

Patterns that keep the prefix stable:
- **Dynamic updates as messages**: inject the current date, a changed file or a mode switch as a tagged note in
  the next user message or tool result, not by editing the system prompt.
- **Modes as tools, not tool swaps**: implement plan mode with `enter_plan_mode` / `exit_plan_mode` tools plus a
  message with the mode's rules, instead of swapping to a read-only tool set.
- **Many tools**: send lightweight deferred stubs in a stable order and let the model load full schemas through
  tool search, instead of adding and removing tools.
- **Model switch**: do the side task in a subagent with its own context; have the main model write a hand-off.
- **Cache-safe side calls** (compaction, summaries, forks): reuse the exact system prompt, tools and messages of the
  parent and append the new instruction at the end, so the side call hits the parent's cache. A summarization call
  with a different system prompt and no tools pays full price for the whole conversation.
- Reserve room in the context window for the compaction prompt and its summary.
- Use the longer cache TTL only when the pauses between turns exceed the default and the numbers say it's cheaper.
- Minimum cacheable prompt length and TTLs depend on the model: check `claude-api`.

Monitor cache hit rate like uptime: a drop of a few points shows up in cost and latency.

## Levers

- Start at the default effort; raise only where it stalls; lower for mechanical work.
- Give the model a way to verify (one test run is cheaper than a retry after a missed bug).
- Batch reads and tool calls so it gathers context in fewer turns.
- Route lookups and summaries to smaller models in subagents; keep judgment on the main model.
- Cheap-first with retry: when outcomes are checkable, run everything at low effort and re-run only failures at
  high effort.
- Keep the expensive model's context lean: trim tool output, push verbose reading to subagents, clear between
  unrelated tasks.
- Remove prompt rituals and contradictory rules (they cost tokens on every call).
- Batch API for non-interactive work; downscale images you don't need in detail.
- Show the model real token and time budgets. Hidden limits cut work off; budgets set too small make it wrap up
  early and leave hand-off notes nobody reads.

## Measuring

- Record usage per task (input, cached input, output) from the API response.
- Signals: low cache share (pauses, model or tool changes), high output for a small change (too much effort or
  retries), total input many times the conversation size (it looped).
- Compare settings on the same 3 to 5 real tasks, separate sessions per setting so caches don't mix.
