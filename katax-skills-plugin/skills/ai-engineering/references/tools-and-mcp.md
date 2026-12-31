# Tools and MCP servers

## A tool = name + description + input schema + your function

The model never runs anything: it asks, your code runs it, you return the result. The model picks tools by
reading the descriptions, so the description is the most important part.

```json
{
  "name": "get_order",
  "description": "Look up one order by its ID and return status, items, total and shipping address. Use when the customer gives an order ID (format ORD-12345) or after find_orders_by_email returned exactly one match. Not for searching by email or name: use find_orders_by_email for that. Returns isError with errorCategory 'not_found' when the ID doesn't exist.",
  "input_schema": {
    "type": "object",
    "properties": {
      "order_id": { "type": "string", "pattern": "^ORD-\\d{5}$", "description": "Order ID, e.g. ORD-12345" }
    },
    "required": ["order_id"],
    "additionalProperties": false
  }
}
```

### Good descriptions

- 3 or 4 sentences (roughly 120+ characters): what it does, when to use it, what it returns.
- A **format hint**: an example of the input ("ORD-12345").
- A **boundary**: when *not* to use it and which tool to use instead.
- **Low overlap** with other tools' descriptions. Two descriptions that share most of their words read as
  duplicates and the model can't tell them apart.
- Descriptive parameter names (`customer_email`, not `q`) with their own descriptions, enums for closed sets.

### Tool set design

- **Design from the model's point of view**: what would it need to do this task well, given what it can reliably do?
  Find out by reading transcripts and watching where it struggles, then revisit with every model upgrade: a tool
  that helped an older model can become a ceiling (a todo list with forced reminders made newer models reluctant
  to revise their plan).
- **Small surface, high bar.** Every tool is another option to reason about. Prefer general tools with simple
  interfaces (shell, SQL, file search) over many overlapping single-purpose ones; keep a narrow tool only when it
  enforces a boundary or testing shows it helps.
- **Let the model find its own context**: a search tool (grep, a query tool) often beats pre-retrieving snippets
  for it. Extend reach with documentation it can search (a skill describing how to query an API) instead of new tools.
- **Interface over examples**: a `status` enum (`pending`, `in_progress`, `completed`) plus one rule replaced
  ~9,000 characters of usage examples in one tool description.
- **Dedicated tools for structured interaction**: asking for a special output format to drive UI (a question with
  options) works only sometimes; a tool that renders the UI, enforces the options and blocks until answered works.
  Don't bolt unrelated concerns onto an existing tool.
- **Tool guidance lives in the tool description**, not repeated in the system prompt.
- **Fewer, sharper tools.** If misrouting grows with the number of tools rather than with one bad description, the
  fix is architecture: merge, remove, or split the tools across agents. More prompt tuning won't fix it.
- **Stable tool set per session.** Adding or removing tools mid-conversation breaks the prompt cache; model modes as
  tools (`enter_plan_mode`) and defer rarely used tools behind tool search (see `caching-and-cost.md`).
- In unattended runs, give the agent a `report_problem` tool (missing file, failing credential, a tool that silently
  returned nothing): those reports expose harness bugs.
- Give each agent only the tools its role needs. An excluded tool can't be misused; "don't call X" in the prompt
  can still be ignored.
- One tool = one action at the level the model thinks in (`schedule_meeting`, not `create_event` +
  `add_attendee` + `send_invite` when they're always done together).
- Return what the model needs, trimmed: drop debug fields, convert unix timestamps and status codes into readable
  values. Normalize the same concept to one shape across tools.
- Make writes idempotent or confirmable; put dangerous actions behind a precondition gate in code (not before the
  customer is verified, not over a limit without a human).

### Validation and errors

Validate inputs in the function and return a **structured** error the caller can act on without parsing text:

```json
{ "isError": true, "errorCategory": "timeout", "isRetryable": true,
  "message": "Inventory service timed out after 5s", "attempted": { "sku": "A-12" } }
```

- Retry **transient** errors (timeout, rate limit, 5xx) with backoff and a cap.
- Don't retry **permanent** ones (validation, permission, not found, business rule): retrying wastes calls.
- **A timeout is not an empty result.** `results: []` is a valid "zero matches" answer; a timeout is an access
  failure. Mixing them up makes the model claim something doesn't exist.
- A clear error message lets the model fix its own call ("order_id must look like ORD-12345") and retry correctly.

### tool_choice and strict tools

- `auto`: the model decides whether to call a tool (default). Say in the prompt or description when to call it.
- `any` / `{"type": "tool", "name": "..."}`: force a call. **Some newer models reject forced tool choice** with an
  error; use `auto` plus `strict: true` schemas (with `additionalProperties: false`) and build for the strictest
  model you might route to. Check `claude-api`.
- `none`: no tools this turn.
- `strict: true` validates tool names and parameters against the schema.

### Calling tools: the protocol

- The response contains `tool_use` blocks (id, name, input), possibly several, possibly with text.
- `stop_reason == "tool_use"` means "run the tools". Run **all** tool calls of that turn, then send **one** user
  message with a `tool_result` per call, each echoing its `tool_use_id`.
- Errors go back as `tool_result` with `is_error: true` and a useful message, not as an exception that kills the loop.
- See `agents-and-workflows.md` for the full loop.

### Security

- Tool results and fetched content are **untrusted data**: they can contain prompt injection. Never let text from a
  tool grant permissions or change the task.
- Authorize inside the function with the real user's identity; never trust an ID the model passes for ownership.
- Secrets stay server-side; never in the schema, the description or the result.

## MCP servers

MCP is a standard connector between AI apps and external systems. A server exposes three primitives, each with a
different controller:

| Primitive | Controlled by | Use for | Analogy |
| :- | :- | :- | :- |
| **Tools** | the model (decides when to call) | actions and queries | POST/GET the model chooses |
| **Resources** | the application (decides when to read) | data to attach as context: files, records, schemas | GET by URI |
| **Prompts** | the user (picks them, e.g. `/command`) | reusable workflows and templates | saved commands |

Resources: **direct** (`docs://documents`) or **templated** (`docs://documents/{doc_id}`, the SDK parses the
params into function args); any MIME type.

### Building one well

- Everything in the tool section above applies: descriptions, boundaries, small sets, structured errors.
- Generate the `inputSchema` from the same validator the server uses, so they can't drift (for katax:
  `toJsonSchema()`; see `katax-mcp-server`).
- Return `isError: true` results for tool failures instead of protocol errors, so the model can see and react.
- Paginate and cap large results; return IDs plus summaries and offer a `get_*` tool for detail.
- Remote servers: OAuth 2.1 with PKCE, scopes per tool, the user's identity in every call. Never a shared admin token.
- Name tools with a consistent verb-noun pattern (`order_get`, `order_list`) so related tools group and sort.
- Server `instructions` can explain cross-tool rules (formats, ID sources, write confirmations) once, instead of
  repeating them in every description.

### Configuring clients

- Secrets as `${ENV_VAR}` in config, never literal.
- Team servers in a committed project config (`.mcp.json` for Claude Code); personal ones at user scope.
- Review a third-party server before connecting it: it runs code and sees your data.
