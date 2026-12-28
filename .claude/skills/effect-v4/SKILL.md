---
name: effect-v4
description: >-
  Use when writing, debugging, or reviewing Effect v4 code in this repo: resolving
  an Effect API, verifying a signature or error shape, or finding idiomatic usage.
  Points at the source, declarations and examples of the installed version, so you
  read real implementations instead of guessing or applying v3 or beta patterns.
  Trigger on any uncertainty about an `effect` import, module, or type.
---

# Effect v4 source reference

The root `package.json` catalog pins the Effect version. The installed package is
the authoritative reference: it ships its TypeScript source, declarations and
examples. Read it instead of guessing or trusting web search.

## Golden rule

**Don't assume, read the source.** If you are not certain of the current shape of
an Effect API, look it up in `node_modules/effect` first. Run `bun install` if the
folder is missing.

## Where things live

| Import | Source |
|--------|--------|
| `effect` (e.g. `Context`, `Effect`, `Layer`, `Schema`, `Data`, `DateTime`) | `node_modules/effect/src/<Module>.ts` |
| `effect/http` | `node_modules/effect/src/http/` |
| `effect/http-api` | `node_modules/effect/src/http-api/` |
| `effect/rpc` | `node_modules/effect/src/rpc/` |
| `effect/sql` | `node_modules/effect/src/sql/` |
| `effect/reactivity` (Atom) | `node_modules/effect/src/reactivity/` |
| `effect/ai` | `node_modules/effect/src/ai/` |
| `effect/cli` | `node_modules/effect/src/cli/` |

These modules have no `unstable` segment. An `effect/unstable/*` import comes from
an old beta and does not resolve.

`@effect/sql-pg` is installed under `packages/db/node_modules/@effect/`, and
`@effect/atom-react` under `apps/react-app/node_modules/@effect/`.

## How to use it

- **Resolve or verify an API:** search the exported symbol:
  `rg "export (declare )?(const|class|interface) <Name>" node_modules/effect/src`
- **Find idiomatic usage:** start with the working `users` example in `apps/` and
  `packages/`, then `node_modules/effect/ai-docs/src/index.md` and
  `node_modules/effect/AGENTS.md`.
- **Confirm an error or option shape** before constructing it.

## Hard rules

- Never edit files in `node_modules/effect`.
- `repos/effect` is an older vendored snapshot, kept for history. Do not read it as
  a reference, import from it, or copy its files into `packages/` or `apps/`.
- Change the version only in the root `package.json` catalog, and keep `effect` and
  every `@effect/*` package on the same version.

## Patterns that differ from v3

- Define services with `Context.Service<Self, Shape>()("Id")` and optional ones with
  `Context.Reference<T>("Id", { defaultValue })`.
- Service keys are yieldable directly: `const db = yield* Database`.
- `SqlError` wraps a structured reason:
  `new SqlError.SqlError({ reason: new SqlError.UnknownError({ cause }) })`.
