# Structured output: extraction and classification

## Get JSON from the API, not from hope

Don't ask for "JSON please" in prose and `JSON.parse` the result. Use one of:

- **Structured outputs**: the API constrains the final response to a JSON Schema. Best when a pipeline consumes the
  response directly.
- **Strict tool use**: a tool whose input schema is the output you want, with `strict: true`; tell the model to call
  it. Forcing it with `tool_choice` works on some models and is rejected by newer ones, so prefer `auto` plus a
  clear instruction, or structured outputs.

Before parsing, check `stop_reason`: a schema-enforcement failure, `max_tokens` or a refusal means the output may be
incomplete; resubmit or handle it. Parse content blocks by `type` (a thinking block may come first). Exact parameter
names change between API versions: check the `claude-api` skill.

## Design the schema so the model can be honest

A schema guarantees the **shape**. It does not make the values true. Design it so "not there" is a valid answer:

```json
{
  "type": "object",
  "properties": {
    "invoice_number": { "type": ["string", "null"], "description": "As printed. null if absent." },
    "category": { "type": "string", "enum": ["utilities", "travel", "software", "other", "unclear"] },
    "total": { "type": ["number", "null"] },
    "line_items": { "type": "array", "items": { "type": "object", "properties": {
      "description": { "type": "string" }, "amount": { "type": "number" } }, "required": ["description", "amount"] } },
    "evidence": { "type": "string", "description": "Short quote from the document supporting the total" }
  },
  "required": ["invoice_number", "category", "total", "line_items"],
  "additionalProperties": false
}
```

- **Nullable** (`["string", "null"]`) for anything that may be missing; say in the description that null is correct
  when absent.
- **Escape values** in enums: `other`, `unclear`. Without them the model forces a wrong label.
- **`required` only for what is always there**: a required field gets invented when the source lacks it (or make
  it required *and* nullable).
- Ask for **evidence** (a quote) for key fields; it reduces invention and makes review fast.
- Explicit criteria per label beat label names alone: "`urgent`: the customer can't use the product now". Put
  them in the field `description`, where the model reads them at the moment it fills the field.
- Examples only for genuinely hard or ambiguous cases, and test that they help: models copy examples.

## Validate values in code, retry with details

```text
model output → schema valid? → business checks (sum of items == total ± 0.01, dates parse, IDs exist)
                                  ├─ ok → accept
                                  └─ fail → retry with: original document + previous output + exact error
```

- Business rules (math adds up, date ranges, referential checks) are your code's job; the schema can't do them.
- **Retry with specifics**: send back the document, the wrong answer and the precise error ("line items sum to
  120.00 but total is 125.00"). "Try again" alone repeats the mistake.
- **Don't retry the impossible**: if the value isn't in the source (`absent_from_source`) or lives in another
  document, retrying only burns money. Return null or flag for a human.
- Cap retries (1 or 2). Log what failed.

## Confidence and routing

- Ask for a confidence score or derive one (self-consistency across samples, validation passes).
- Route below a threshold (e.g. 0.7) to a human; auto-accept above. Tune the threshold on the eval set.
- Measure accuracy **per category**: the overall average can hide one category that's always wrong.

## Bulk extraction

- Batch APIs: about half the cost, results within 24h, each item has a `custom_id`. Resubmit only the failed
  `custom_id`s.
- Don't batch when the caller is waiting (a pre-merge check, a UI).
- For large multi-part inputs (a big PR, a long contract), do one pass per part plus one integration pass instead
  of a single giant pass.
