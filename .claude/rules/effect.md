---
paths:
  - "apps/**/*.ts"
  - "apps/**/*.tsx"
  - "packages/**/*.ts"
  - "packages/**/*.tsx"
---

# Effect rules

- Look an API up in `node_modules/effect/src` before you use it. Effect 4 differs from what you remember of v3
- An expected failure is a `Schema.TaggedError` from `packages/domain/src/errors/`, listed in the contract. A defect ends in `Effect.die` or `Effect.orDie`. Never throw
- Ask for a service with `yield*`; only an app's entry point (`apps/api/src/index.ts`, `apps/react-app/worker/index.ts`) chooses its live layer
- Acquire a database connection per request, after the input is decoded. Never keep one in a module variable
- SQL lives in `packages/db/src/queries/`, written with the Effect SQL template. Drizzle defines tables and migrations only
- `packages/cloudflare/src/worker.ts` is the one place that joins Effect to promises, so `.then()` is allowed there alone
