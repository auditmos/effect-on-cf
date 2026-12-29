# General TypeScript rules

Biome and `tsc` already enforce: no explicit `any`, no `@ts-ignore`, type-only imports, no `.then()` chains, and in source folders no thrown built-in `Error` and no `Error` subclass. The plugins are in `.biome-plugins/`.

- Prefer `unknown` over `any`, narrowed with a schema or a type guard
- Prefer discriminated unions over boolean flags
- `satisfies` for checked object literals, `as const` for readonly literals
- Max 500 lines per source file; split it when it grows past that

## Bug fix workflow

1. Write a failing test that reproduces the bug, without touching the implementation
2. Show the failing test and propose a fix, then wait for approval
3. Implement the fix, so the test passes
4. Run the full suite to confirm no regressions
