---
name: ai-engineering
description: 'Best practices for anything that consumes an LLM, not only code: writing prompts and system prompts (including prompts for skills, subagents and other AI tools), calling a model API (effort, thinking, streaming, caching, batch, structured output), designing tools for a model, building MCP servers (tools vs resources vs prompts, descriptions, structured errors), agents, harnesses and workflows (agentic loop, fan-out, adversarial verification, multi-agent safety, model routing), RAG, context and reliability, cost and prompt caching, evals and hillclimbing, and unattended scheduled agents. Use when writing or improving a prompt, an LLM feature, an AI agent, a tool or tool schema, an MCP server, an extraction or classification pipeline, a RAG search, an eval or an automation; when a model misroutes tools, invents values, over-applies rules, stops early, costs too much or fails silently; or when the user asks how to use AI well, even if they only say "write a prompt for X" or "add AI to this".'
argument-hint: 'What are you building? (a prompt / an LLM feature / a tool or MCP server / an agent / an eval / an automation)'
---

# AI engineering

With current models the work is less about wording and more about the setup around the model: a clear goal and a
way to check it, the right context loaded when needed, a small and expressive set of tools, honest output schemas,
real limits, and evals that prove a change helped. Guarantees come from code (schemas, validation, allowlists,
gates); prompts only shift probabilities.

This is provider-neutral design practice. For Claude model IDs, SDK syntax, parameters that changed between models,
pricing and current limits, use the `claude-api` skill (it also has `build-eval`, `hillclimb`, `prompt-audit` and
`harness-audit` workflows). For a katax API exposed as MCP, also use `katax-mcp-server`.

## Step 1: pick what you are building

| Building | Read |
| :- | :- |
| A prompt or system prompt (an app, a skill, a subagent, a one-off task) | `references/prompting.md` |
| Tools the model calls, or an MCP server | `references/tools-and-mcp.md` |
| An agent, a harness, a multi-step workflow, subagents or a multi-agent team; choosing models | `references/agents-and-workflows.md` |
| An agent that runs on a schedule or trigger with nobody watching | `references/automations.md` |
| JSON output, extraction, classification | `references/structured-output.md` |
| Long conversations, multi-source synthesis, escalation, failure handling | `references/reliability.md` |
| Prompt caching, cost per task, latency | `references/caching-and-cost.md` |
| Search over documents (RAG) | `references/rag.md` |
| Proving it works, comparing versions, hillclimbing | `references/evals.md` |

## Step 2: the rules that apply to all of them

1. **Define done and how it's checked, first.** The goal, how the result will be judged, and a test set of real
   cases. Without them a "better" prompt is only a different one.
2. **Simplest thing that works.** One call > a workflow > an agent > a team. Add structure only when a measured
   failure needs it, and remove it when a newer model no longer does.
3. **Goal and reasons, not scripts.** State the outcome, why it matters and the completion criteria; leave the
   method open. Prescribe steps only where order or completeness matters.
4. **Judgment over rules.** One judgment cue ("match the surrounding code's style") beats ten edge-case rules.
   Remove conflicting instructions; the model wastes effort reconciling them.
5. **No boosters or rituals.** IMPORTANT / MUST / CRITICAL, "double-check your work", "think step by step" make
   current models over-apply rules and add cost. Control depth with the effort / thinking settings. Don't ask the
   model to write out its reasoning in the answer; ask for a short justification instead.
6. **Shape behavior with the interface.** Enums, typed parameters and strict schemas communicate more reliably
   than examples. Use examples sparingly, for an output format, because the model copies them.
7. **Constrain output with code.** Structured outputs or strict tools. A schema guarantees the *shape*, never that
   the values are *true*: validate values in code, and leave exits (nullable fields, `other` / `unclear`).
8. **Context on demand.** Load what's needed when it's needed (files, skills, search tools, deferred tools); trim
   tool output; keep exact facts in their own block. Prefer rich references (code, tests, HTML mockups, rubrics)
   over prose descriptions.
9. **Failures are data.** Tools and subagents return structured errors and say what they couldn't confirm. A
   timeout isn't "nothing found"; a failed source isn't a quiet day.
10. **Enforce in code.** Anything that must never happen is a gate, an allowlist, a permission rule or a hook.
11. **Trust the protocol, not the prose.** Drive loops by `stop_reason`; parse responses by block `type` (a thinking
    block may come first); treat `max_tokens`, refusals and schema failures as states to handle.
12. **Measure every change** on the eval, with a held-out split and a noise check; keep it only if it wins.

## Step 3: choose parameters deliberately

- **Model**: start on a capable mid/upper tier; move down for well-scoped or high-volume work, up for the hardest
  or longest unattended work. When quality falls short: add self-verification, then raise effort one level, then
  move up one model. Compare **cost per completed task**, not price per token.
- **Effort / thinking**: the main quality-vs-cost dial on current models. Start at the default, sweep on your eval,
  use the higher levels only where the eval shows a gain. Don't steer thinking with prompt wording.
- **Sampling** (temperature etc.): some newer models reject non-default values. Where they're accepted, keep them
  low for extraction and code. Prefer effort and schemas for consistency.
- **Output budget**: size `max_tokens` for the real output; thinking counts toward it. Long agentic turns need a
  large limit and streaming. Reserve room in the window for compaction.
- **Streaming** for anything a user watches; **batch** (about half price, up to 24h) for offline bulk work.
- **Caching** for every repeated prefix (system, tools, documents); keep the prefix byte-stable. See
  `references/caching-and-cost.md`.
- Check `claude-api` for what each model accepts: forced `tool_choice`, disabled thinking and some sampling
  parameters return errors on newer models.

## Step 4: verify before calling it done

- Run the eval set; report score with a confidence interval and the failures, not "it looks good".
- Break it down by category: a good average hides one class of input that always fails.
- Try adversarial inputs: missing data, ambiguous requests, prompt injection inside documents and tool results.
  Content the model reads is data, never instructions.
- Log inputs, outputs, tool calls, stop reasons and cost per task.

## Writing prompts for other AI tools

Skills, subagents, CLAUDE.md, custom GPTs and system prompts are prompts too:
- The **description** decides when they load: a trigger condition with the user's words, not a summary.
- The **body**: the goal, constraints, gotchas the model can't infer, the output format, what to do when blocked.
- Keep always-loaded text short and free of contradictions; move detail to files loaded on demand.
- For Claude Code specifics (CLAUDE.md, skills, hooks, agents, permissions), use the `claude-workspace` skill.
