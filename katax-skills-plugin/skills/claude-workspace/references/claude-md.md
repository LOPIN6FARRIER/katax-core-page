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

One line on what the repo is for, then mostly what Claude **can't discover by reading the code**: gotchas, exact
commands, conventions with their reason, and pointers to skills.

```markdown
Billing API for the storefront (Express + TypeScript).

- Tests: `pnpm test:unit` for one package, `pnpm check` before saying a task is done (it runs lint, types, tests).
- SQL lives only in `*.repository.ts`, because the audit hook blocks it elsewhere.
- Types for API payloads live in `src/types/api.ts` and nowhere else.
- `legacy-ledger` is called indirectly through the `LEDGER_URL` webhook; grep won't find the caller.
- Migrations already applied are immutable: add a new one. The release procedure is the `release` skill.
- Match the surrounding code's comment density, naming and idiom.
```

Leave out: folder trees and code descriptions (Claude reads the code, and descriptions go stale), "think hard" or
"be thorough" (use effort), step-by-step procedures (skills), fixes for mistakes from months ago, anything a linter,
formatter or hook already enforces, and capitalized boosters.

Before adding a line, ask: would Claude get this wrong without it? Is it needed in *every* session? Is it still
true with the current model? If not, move it to a rule or skill, or delete it.

## When rules are ignored, or over-applied

1. Too many rules: adherence drops as the file grows. Cut.
2. Vague rule: rewrite it as specific and checkable, with the replacement named and the reason.
3. Over-applied rule (Claude does it everywhere, even where it doesn't fit): remove the caps and "always", say
   when it applies and why, or replace it with a judgment cue.
4. Contradiction somewhere else (nested CLAUDE.md, a rule, a skill, the system prompt): run `/doctor prompt-audit`.
5. Written for an older model: rerun `/doctor prompt-audit` after every model change and drop workarounds.
6. It must never be broken: move it to a hook, a deny rule or CI.
7. Lost after compaction: boundaries said in chat can be dropped; durable ones belong in files.
