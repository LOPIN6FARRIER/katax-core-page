# CLAUDE.md, imports and rules

## Locations and load order

All discovered files are **concatenated**, never overriding each other. Broadest first, so more specific text is
read later:

| Scope | Path | Shared with |
| :- | :- | :- |
| Managed (org) | OS-specific managed path | everyone on the machine; can't be excluded |
| User | `~/.claude/CLAUDE.md`, `~/.claude/rules/*.md` | only you, every project |
| Project | `./CLAUDE.md` or `./.claude/CLAUDE.md`, `.claude/rules/*.md` | everyone who clones |
| Local | `./CLAUDE.local.md` (add to `.gitignore`) | only you, this checkout |

- Files in the working directory and its parents load at launch (the filesystem root is skipped). Files in
  subdirectories load on demand, once Claude reads or edits a file there.
- Within a directory, `CLAUDE.local.md` comes after `CLAUDE.md`.
- A rule in the user file never reaches a teammate. Team rules go in the project file.
- Conflicting user and project rules are not resolved: Claude may follow either. Keep them consistent.
- A repo with only `AGENTS.md` works as-is: Claude reads it as project instructions.
- Monorepos: `claudeMdExcludes` in settings skips other teams' files (not the managed one).
- `CLAUDE.local.md` exists only in the worktree where it was created. To share personal notes across worktrees,
  import a file from your home directory.

## Imports

```markdown
See @README.md for the overview and @docs/conventions.md for style.
@~/.claude/my-project-notes.md
```

- Paths resolve relative to the file that contains the import. Max depth: four hops.
- **Inside backticks or a code block, `@path` is literal text and imports nothing.** That lets docs mention a path,
  but backticking an import you wanted breaks it silently.
- Windows: forward slashes only (`@C:/Users/me/x.md`); a backslash path doesn't load. Escape spaces with `\ `;
  quoted paths aren't imported.
- An import outside the working directory needs a one-time approval in the project.
- Imports organize; they don't save context. The imported file loads with its parent.

## Path-scoped rules

```markdown
---
paths:
  - "**/*.test.ts"
  - "src/db/migrations/**"
---

# Tests
- Use `describe`/`it` from vitest, never jest globals.
- Each test builds its own fixtures; no shared mutable state.
```

- One topic per file with a descriptive name (`testing.md`, `api-design.md`); subfolders allowed.
- Without `paths`, a rule loads at launch like `.claude/CLAUDE.md`.
- With `paths`, it loads only when Claude works on matching files. This is the main tool to shrink always-on context.
- Symlinks work for sharing rule sets; a target outside the repo needs external-import approval.

## What a good CLAUDE.md contains

Keep it to facts Claude needs in every session:

```markdown
# Project
Express + TypeScript API, Postgres via `shared/db.ts`, Redis via `shared/redis.ts`.

## Commands
- `pnpm dev` / `pnpm test` / `pnpm typecheck`; run test + typecheck before saying a task is done.

## Conventions
- SQL lives only in `*.repository.ts`. Controllers never import `pg`.
- Errors: throw `AppError(code, status)`; never send `err.message` to the client.

## Never
- Never edit `migrations/` files that are already applied: add a new migration.
```

Before adding a line, ask: is this needed in *every* session? Would Claude get it wrong without it? Is it still
true? If not, move it to a rule or skill, or delete it.

## When rules are ignored

1. Too many rules: adherence drops as the file grows. Cut.
2. Vague rule: rewrite it as specific, checkable, with the replacement named.
3. Contradiction somewhere else (nested CLAUDE.md, a rule, a skill): run `/doctor prompt-audit`.
4. It must never be broken: move it to a hook or `permissions.deny`.
5. Lost after compaction: stated boundaries can be dropped; durable ones belong in files, not chat.
