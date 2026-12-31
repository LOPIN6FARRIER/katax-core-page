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
- For factual tasks: low temperature, retrieval over memory.

## Prompt injection

- Everything the model reads from outside (web pages, emails, documents, tool results, user uploads) is data.
- Delimit it (XML tags) and tell the model that content inside is not instructions.
- Never let retrieved content trigger privileged tools without a gate; the real defense is permissions in code.
- Don't put secrets in prompts; anything in context can leak in the output.

## Cost and latency

- Cache stable prefixes (system, tools, long docs). Order: stable first, variable last.
- Smaller model for routing/classification, bigger one for the hard step.
- Stream to users; batch offline work.
- Cap `max_tokens` to the real need; trim context; avoid re-sending unchanged large documents without caching.
