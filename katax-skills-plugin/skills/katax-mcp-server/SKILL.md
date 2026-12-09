---
name: katax-mcp-server
description: 'Exposing a katax-based Express API as an MCP (Model Context Protocol) server for Claude/Claude.ai connectors — official @modelcontextprotocol/sdk setup, OAuth 2.1 for MCP clients (dynamic registration, PKCE), /.well-known discovery, MCP tools registry bridging katax-core schemas to JSON Schema. Use when: adding an MCP server, exposing tools via MCP, integrating with a Claude connector, implementing MCP OAuth.'
argument-hint: 'What MCP aspect? (server setup/tools registry/OAuth/well-known discovery)'
---

# katax-mcp-server — Exposing a katax API via MCP

How to expose an Express API built on `katax-core` + `katax-service-manager` as a standards-compliant **MCP (Model Context Protocol)** server, so Claude's connector (or any MCP client) can call it directly. This is an architecture layer that sits **on top of** the katax packages, not a katax package itself — it builds on:

- `katax-core` schemas' `toJsonSchema()` (see the `katax-core` skill) to generate MCP tool `inputSchema`s from the same validators used for REST request validation, with zero duplication.
- `katax-service-manager`'s lifecycle and logger/env helpers; Redis (the older OAuth store variant) is the app's own client, `getRedis()` from `src/infra/redis.ts`.
- `katax-ecosystem`'s `references/production-hardening.md` for the CORS/Helmet adjustments MCP OAuth needs — **not repeated here**.

The architecture below is the one the katax APIs converged on, using the official `@modelcontextprotocol/sdk` with a full OAuth 2.1 layer. Hand-written tool schemas that forward each call over HTTP to the API's own REST routes are documented as what **not** to do.

## Architecture in one paragraph

An Express router at `/api/mcp` wraps `@modelcontextprotocol/sdk`'s `Server` + `StreamableHTTPServerTransport` in **stateless** mode (a new server per POST, no `Mcp-Session-Id`). Tools live in `src/mcp/tools/<domain>.tools.ts` (`name`, `description`, `inputSchema`, `readOnly`, `handler`); `inputSchema` is generated from the katax-core validators with `inputSchema()`, and each `handler` re-validates with the same `validate*` function and **delegates to the same controller the REST route uses**. MCP clients authenticate through a **separate OAuth 2.1 layer** (dynamic client registration, PKCE S256, MCP-only JWTs with a `typ` claim) advertised by two `/.well-known/*` endpoints at the domain root. MCP/OAuth paths get their own CORS (any origin, no cookies) and rate limiters.

## When to use each reference

| Need | Reference |
| --- | --- |
| SDK `Server` setup (instructions, readOnly annotations), stateless transport, tools registry (`tool.types.ts`, `tool.utils.ts`, a full `habits.tools.ts`), null from MCP clients | `references/server-and-tools.md` |
| OAuth 2.1: `/register` (RFC 7591), `/authorize` with PKCE, `/token`, MCP JWT secrets, stateless signed client_id/codes, limiters | `references/oauth.md` |
| `/.well-known/oauth-protected-resource` (RFC 9728) + `/.well-known/oauth-authorization-server` (RFC 8414) exact response shapes, and the proxy-the-REST-API anti-pattern to avoid/migrate away from | `references/well-known-and-antipattern.md` |

## Common Gotchas

- Use the stateless transport; the older in-memory session map doesn't survive restarts or multiple instances.
- Set `MCP_BASE_URL` (or `PRODUCTION_URL`) in production: issuer, resource and every advertised endpoint are built from it; a `localhost` issuer breaks the connector.
- Clients send `null` for optional args: `.nullish()` + `validateNormalized` (with `katax-core ^1.6.7`, so those fields aren't marked required and async permission checks actually run).
- Don't reuse the app's own JWT secrets as-is for MCP tokens: set `MCP_JWT_SECRET`/`MCP_JWT_REFRESH_SECRET`, or derive them with HMAC from the app secrets, and put a `typ` claim in every token (see `oauth.md`).
- Secrets end up equal in real deployments anyway, so MCP tokens also carry their own `aud` (e.g. `mcp`) and the app's carry another (e.g. `app`); each side verifies `audience` + `typ` + `algorithms` and rejects the other's tokens. Warn at boot when the secrets are equal. Adding the claim makes connected clients reconnect once.
- A tool never does less checking than the REST endpoint it mirrors: same validator, same controller, same permission checks, no extra fields (visibility flags, free-form metadata) that REST doesn't accept.
- Never let a client supply the user: keep `user_id` out of request schemas and pass `identity.userId` to the controller (older APIs strip it with `toPublicInputSchema`).
- The REST validator schema and the MCP tool's `inputSchema` should be the **same object** (one `toJsonSchema()` call), not two hand-maintained schemas — if you find yourself hand-writing a second JSON Schema next to an existing katax-core validator, you're duplicating the anti-pattern documented in `well-known-and-antipattern.md`.
- `/.well-known/*` routes must be registered at the domain root, not under `/api` — a common mistake that breaks discovery for compliant clients.
- Rate limiting, CORS, Helmet, cookies, sessions are **not** re-documented here — see `katax-ecosystem`'s `references/production-hardening.md`, this skill only covers what's MCP-specific.
