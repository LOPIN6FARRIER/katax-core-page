---
name: ai-engineering
description: 'Best practices for anything that consumes an LLM, not only code: writing prompts and system prompts (including prompts for skills, subagents and other AI tools), calling a model API (temperature, streaming, caching, batch, structured output), designing tools for a model, building MCP servers (tools vs resources vs prompts, descriptions, structured errors), agents and workflows (agentic loop, routing, orchestrator-workers, subagents), RAG, context and reliability (exact facts, escalation, provenance, confidence routing) and evals with graders. Use when writing or improving a prompt, an LLM feature, an AI agent, a tool or tool schema, an MCP server, an extraction or classification pipeline, a RAG search, or an eval; when a model misroutes tools, invents values, loses facts in long conversations or fails silently; or when the user asks how to use AI well, even if they only say "write a prompt for X" or "add AI to this".'
argument-hint: 'What are you building? (a prompt / an LLM feature / a tool or MCP server / an agent / an eval)'
---

# AI engineering

Working with a model is engineering, not wording: decide the task, make success measurable, give the model only
what it needs, constrain the output, and verify. Guarantees come from code (schemas, validation, allowlists, gates);
prompts only shift probabilities.

This skill is provider-neutral design practice. For Claude model IDs, SDK syntax, pricing and current limits, use
the `claude-api` skill. For a katax API exposed as MCP, also use `katax-mcp-server`.

## Step 1: pick what you are building

| Building | Read |
| :- | :- |
| A prompt or system prompt (for an app, a skill, a subagent, a one-off task) | `references/prompting.md` |
| Tools the model calls, or an MCP server | `references/tools-and-mcp.md` |
| An agent, a multi-step workflow or subagents | `references/agents-and-workflows.md` |
| JSON output, extraction, classification | `references/structured-output.md` |
| Long conversations, multi-source synthesis, escalation, failure handling | `references/reliability.md` |
| Search over documents (RAG) | `references/rag.md` |
| Proving it works and comparing versions | `references/evals.md` |

## Step 2: the rules that apply to all of them

1. **Define done first.** Write the goal and 3 to 10 test inputs, including edge cases, before the first prompt.
   Without them there's no way to tell a better prompt from a different one.
2. **Simplest thing that works.** One well-written call > a workflow > an agent. Add steps, tools or agents only
   when a measured failure needs them.
3. **Clear and direct.** Lead with the task in one sentence, then context, then rules, then the output format.
   Instructions, not questions. Say what to do, not only what to avoid.
4. **Structure the input.** Separate instructions, data and examples with XML tags (`<document>`, `<examples>`).
   Put long documents first and the question last.
5. **Show, don't describe.** 2 to 5 varied input/output examples beat a paragraph of rules for format and edge cases.
6. **Constrain the output with code, not adjectives.** Use a JSON Schema or a forced tool. A schema guarantees the
   *shape*, never that the values are *true*. Validate values in code.
7. **Leave an exit.** Nullable fields, `"other"` / `"unclear"` enum values, "say you don't know": otherwise the model
   invents.
8. **Least context.** Send what the task needs: trimmed tool output, the relevant chunks, exact facts in their own
   block. Extra context costs money and accuracy.
9. **Failures are data.** Tools and subagents return structured errors (what failed, what was tried, whether to
   retry). A timeout isn't "nothing found".
10. **Enforce in code.** Anything that must never happen (a refund over a limit, a write without verification) is a
    gate, an allowlist or a hook. A sentence in the prompt doesn't stop it.
11. **Trust the protocol, not the prose.** Drive loops by `stop_reason`, never by parsing "done" in the text.
12. **Measure every change.** Re-run the eval after each prompt edit; keep the version that scores better.

## Step 3: choose parameters deliberately

- **Temperature** (on models that expose it): 0 to 0.3 for extraction, code, classification and facts; 0.4 to 0.7
  for summaries and writing; 0.8 to 1 for brainstorming.
- **Model size**: start with the most capable model to find the ceiling, then try a smaller one against the eval.
- **Streaming** for anything a user watches; **batch** (about half the price, up to 24h) for offline bulk work.
  Don't batch anything with an SLA shorter than the batch turnaround.
- **Prompt caching** when a long prefix (system prompt, tools, documents) repeats: put stable content first and
  mark the cache breakpoint. It isn't automatic, the prefix must match exactly, and there is a model-dependent
  minimum length and a short TTL (minutes by default, longer as an option). Check `claude-api` for current numbers.
- **Extended or adaptive thinking** for hard multi-step reasoning. Turn it on when the eval shows a gain, since it
  costs tokens and latency.
- **Max tokens**: size it for the real output. Treat a `max_tokens` stop as an error to surface, not a result.

## Step 4: verify before calling it done

- Run the eval set. Report the score and the failures, not "it looks good".
- Check by category: a good average can hide one class of input that always fails.
- Try adversarial inputs: missing data, ambiguous requests, prompt injection inside documents or tool results.
  Content the model reads is data, never instructions.
- Log inputs, outputs, tool calls and stop reasons, so you can debug production failures.

## Writing prompts for other AI tools

Skills, subagents, CLAUDE.md, custom GPTs and system prompts are prompts too:
- The **description** decides when they load: what it does and when to use it, with the user's words.
- The **body** is instructions: role in one line, steps, the output format, what to do when blocked.
- Keep always-loaded text short; move detail to files loaded on demand.
- For Claude Code specifics (CLAUDE.md, skills, hooks, agents), use the `claude-workspace` skill.
