# Prompting

## Workflow

1. Set the goal and how success is checked.
2. Build a small eval set (see `evals.md`).
3. Write the first prompt.
4. Run the eval and read the failures.
5. Change one thing aimed at the root cause of the failures you saw.
6. Re-run. Keep the change only if the score improves on held-out cases.

## What changed with current models

| Older advice | Current advice |
| :- | :- |
| Rules for every edge case | A judgment cue plus the context to apply it |
| Many examples of the behavior | An expressive interface (enums, typed params, schemas); examples only for format |
| Put everything up front | Progressive disclosure: load context when it's needed |
| IMPORTANT / MUST / CRITICAL | Plain sentences; emphasis makes the model over-apply the rule |
| "Think step by step", `<thinking>` scaffolds | Effort / thinking settings; asking for written-out reasoning can be refused |
| "Double-check your work" rituals | One completion check on the final output, or a real test |
| Step-by-step method | Outcome, reasons, completion criteria; method left open |
| Repeat tool guidance in the system prompt | Put tool guidance in the tool description |
| Markdown spec | Rich references: code, tests, HTML mockups, rubrics |

When migrating to a new model, remove workarounds written for the old one and re-run the eval (a prompt audit
finds them).

## Anatomy of a good prompt

```xml
Triage incoming support emails for the store's support team. The goal is that every email reaches the
right queue within a minute, and nothing that needs a human is auto-answered.   ← task, goal, why

<context>
Queues: billing, technical, sales, other. Refunds over $500 need a human because finance must sign them off.
</context>

<policies>...</policies>                                                          ← what it can't guess

Done means: exactly one queue per email, the order ID extracted when present, and needs_human set
when a policy requires it. When the email is ambiguous, use "other" and say why in one sentence.  ← completion criteria

<email>{{EMAIL}}</email>                                                          ← data last, delimited
```

With a strict output schema (an enum for the queue, a nullable `order_id`), most of the rules above live in the
schema instead of the prose.

## Principles

- **Clear and direct**: lead with the task; imperative verbs; say explicitly what you want.
- **Say why** for anything non-obvious: "no ellipses, because a text-to-speech engine reads this". The model
  generalizes from the reason, and knows where the rule doesn't apply.
- **Outcome and score, not method**: "make it faster; keep a change only if it's clearly faster and every test
  passes; show times before and after" lets the model find a better approach than the one you'd script.
- **State constraints that change the result**: offline single file, 60 fps on a laptop, no outside libraries,
  time budget ("aim for about 60 minutes"), whether to finish fast or use the resources available.
- **Autonomous tasks**: say that nobody will answer questions, and when it should stop anyway (before anything
  destructive, when blocked for a reason it can't explain).
- **Attach, don't describe**: give the screenshot, sketch, PDF or spreadsheet instead of retyping it.
- **Ask for the problems too**: "also tell me what in these documents doesn't match up", "at the end, list what's
  still weak or what you couldn't check", "mark anything you couldn't confirm and where you looked".
- **Specific negative lists for taste**: "avoid a generic look" swaps one default for another; name the patterns
  to avoid (cream backgrounds, numbered section labels, pill buttons), and add the replacement if you dislike it.
- **Structure long inputs**: documents in XML tags with their source, at the top; the question at the end.
- **Positive instructions**: "write in flowing paragraphs" beats "don't use bullet points".
- **Action vs. advice**: "change the function" vs. "suggest changes". Models do what's asked.
- **Finished artifacts**: ask for the spreadsheet / file / page, not an outline of it.

## System prompt vs. user message

- System: stable role, product context, rules, output format. Cacheable: no timestamps or per-request values.
- User: the task-specific input and data. Dynamic state (time, changed files, mode) goes in messages, not in the
  system prompt.

## Prompt chaining

Split a task into steps when one prompt keeps failing at a part of it: extract, then analyze, then write. Each step
gets the previous output, which you validate in code before continuing.

## Follow-ups and iteration

- Expect a follow-up; the best results are often iterative.
- Make it specific: "make every crop look good enough to eat", not "improve it". Protect what works: "keep the
  facts and formulas as they are".
- Change requests on existing work: say what changed, that everything else stays, and where to put the new version
  so old and new can be compared.
- For quality-critical output, have a fresh reviewer (a subagent or new session) critique it "like a picky expert",
  then revise; cap it at two rounds. Use blind comparisons (new vs. old, random order) to pick a version.
- In long chats where earlier answers are settled, say so, so the model doesn't keep reopening them (omit this for
  analyses where a later step may expose an earlier mistake).

## Prompts for one-off work with an assistant

Same rules in chat: who you are and the goal, the task, the constraints, the format. Treat the first answer as a
draft; give specific feedback; start a new conversation when the thread has drifted.
