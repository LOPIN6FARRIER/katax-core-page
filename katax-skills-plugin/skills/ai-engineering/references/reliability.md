# Context and reliability

## Keep exact facts exact

Summaries drift: "15% discount on order ORD-48213" becomes "a discount was discussed". In long conversations,
extract hard values into a block that's re-sent verbatim every turn, separate from any summary:

```xml
<case_facts>
customer_id: C-1042 (verified 2026-03-02)
order_id: ORD-48213
promised_discount: 15% (agent, turn 4)
refund_requested: 89.90 USD
</case_facts>
```

- Update it in code when a tool confirms a fact; don't let the model rewrite it freely.
- Trim tool outputs to the fields the task needs. Fifty raw fields bury the three that matter ("lost in the middle").
- For research agents: "Keep each tool output small. Use narrow search terms and print only the few lines or the one
  section you need; widen only if the first look misses. The reader sees only your final answer, so anything you
  found and left out is lost to them."
- Keep long task lists and progress in a file the agent re-reads, not only in the conversation: compaction can drop
  old turns, the file persists.
- Put the most important instructions and the question at the end of long contexts, documents at the top.

## Escalate for real reasons

| Situation | Action |
| :- | :- |
| The user explicitly asks for a human | escalate |
| No policy covers the case (policy gap) | escalate |
| An action exceeds a limit (amount, permission) | escalate, enforced by a gate in code |
| More than one record matches | ask for another identifier; never guess |
| User is frustrated but the request is covered | resolve it; frustration alone isn't a reason |

Escalation is a structured handoff (fixed JSON keys: who, what, facts, actions taken, why), so the human doesn't
start over.

## Errors across sources and agents

- **Report failures with detail**: type, attempted query, partial results, alternatives. "Unavailable" alone
  leaves the coordinator blind.
- **Timeout ≠ empty**: retry access failures; accept "0 matches" as an answer.
- **Show the gaps**: label each section of a synthesized report FULL / PARTIAL / MISSING so gaps can't disappear
  quietly.
- **Keep provenance**: every number keeps its source and date. When credible sources disagree, show both and flag
  the conflict; never silently pick one.
- **Route on confidence**: low confidence goes to review.
- **Report per slice**: per category, per source, per customer segment; averages hide failures.

## Hallucination controls

- Allow "I don't know" / null explicitly.
- Ground answers in provided documents and ask for quotes before conclusions; reject claims without a quote.
- Ask for citations (or use the API's citations feature) and verify that they exist in the source.
- For factual tasks: retrieval over memory, and low temperature where the model still accepts it.

## Prompt injection

- Everything the model reads from outside (web pages, emails, documents, tool results, user uploads) is data.
- Delimit it (XML tags) and tell the model that content inside is not instructions.
- Never let retrieved content trigger privileged tools without a gate; the real defense is permissions in code.
- Don't put secrets in prompts; anything in context can leak in the output.

## Refusals and stop states

- A refusal can arrive as a normal response with `stop_reason: "refusal"` (and a category). Handle it explicitly:
  don't parse it as an answer.
- Asking a model to reproduce its internal reasoning in the output can be refused; ask for a short justification.

## Verification of agent output

- Checks the model can run itself: tests, builds, scored simulations, render-and-inspect loops ("render it, zoom
  in, fix whatever looks worst").
- At low effort a model may report work as done without running anything; instruct it to run a real check that
  exercises the change, or say which check it couldn't run and why.
- Humans review visual and aesthetic output; the model's review is a first pass.
- Ask for the final list of gaps: what's still weak, what couldn't be confirmed.

Cost and latency levers are in `caching-and-cost.md`.
