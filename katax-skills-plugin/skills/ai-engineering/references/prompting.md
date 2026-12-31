# Prompting

## Workflow

1. Set the goal and success criteria.
2. Build a small eval set (see `evals.md`).
3. Write the first prompt.
4. Run the eval and read the failures.
5. Apply one technique aimed at the failure you saw.
6. Re-run. Keep the change only if the score improves.

Change one thing at a time; otherwise you can't tell what helped.

## Anatomy of a good prompt

```xml
You are reviewing customer support tickets for an e-commerce store.   ← role + task in one line

<context>
Tickets come from email. Policies are in <policies>. Refunds over $500 need a human.  ← what it can't guess
</context>

<policies>...</policies>

<instructions>                                                          ← steps, specific and checkable
1. Classify the ticket as one of: refund, shipping, account, other, unclear.
2. Extract the order ID if present (format ORD-12345); otherwise null.
3. If the category is refund and the amount is over $500, set needs_human to true.
</instructions>

<examples>                                                              ← 2 to 5 varied, including an edge case
<example><ticket>...</ticket><output>{...}</output></example>
</examples>

<ticket>{{TICKET}}</ticket>                                             ← data last, clearly delimited

Return only the JSON described above.                                   ← output format
```

## Techniques and when they help

| Symptom | Fix |
| :- | :- |
| Generic answer | Add context: who the audience is, what it's for, constraints |
| Wrong length or format | State it explicitly, or show one example |
| Ignores part of the instructions | Number the steps; move the key rule closer to the end; remove contradictory rules |
| Confident but wrong | Allow "I don't know"; ask for quotes from the source before the answer; ask for a confidence level |
| Inconsistent across runs | Lower temperature; add examples; use a schema |
| Wrong tone | Describe the tone in plain words, with an example sentence |
| Mixes data with instructions | Wrap data in XML tags; say that content inside the tags is data |
| Hard reasoning fails | Ask it to think step by step in `<thinking>` before `<answer>`, or enable thinking |
| One prompt does too much | Split into a chain: each call does one job, with a check between steps |

## Principles

- **Clear**: simple words, explicit about what you want. **Direct**: imperative verbs, not questions.
- **Specific**: list the qualities the output must have and the steps to follow.
- **Positive instructions**: "write in flowing paragraphs" works better than "don't use bullet points".
- **Explain the reason** for unusual rules: "no ellipses, because a text-to-speech engine reads this". The model
  generalizes from the reason.
- **Examples are strong**: they get copied. Make them varied so the model doesn't copy one surface pattern; wrap
  them in `<example>` tags.
- **Long context**: documents at the top, query at the bottom; give each document a source/title tag; ask for
  relevant quotes first.
- **Prefill / start of answer** (where supported): starting the assistant turn with `{` or a tag forces the format.
  On APIs with structured output, prefer the schema.
- **Don't over-emphasize.** Modern models follow instructions closely; ALL CAPS and "CRITICAL" on everything leads
  to overreacting. Save emphasis for the one rule that matters.
- **Be explicit about action vs. advice**: "change the function" vs. "suggest changes". Models do what's asked.

## System prompt vs. user message

- System: stable role, rules, format, tools policy. Cacheable.
- User: the task-specific input and data.
- Don't put per-request data in the system prompt; it breaks caching and mixes concerns.

## Prompt chaining

Split a task into steps when one prompt keeps failing at some part: extract, then analyze, then write. Each step
gets only the previous step's output, which you can validate in code (a gate) before continuing. You pay in latency
and get accuracy and debuggability.

## Prompts for one-off work with an assistant

The same rules apply in chat: set the stage (who you are, the goal, the context), define the task (write, analyze,
build), give rules (style, format, an example). Treat the first answer as a draft: give specific feedback
("shorter, and drop the intro"), and start a new conversation when the thread has drifted.
