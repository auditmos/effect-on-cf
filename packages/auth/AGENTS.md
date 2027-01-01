# Auth

Sign-in, accounts, password links and API keys. The [project rules](../../.agents/skills/effect-on-cf/SKILL.md), section 7, say how accounts and access work.

- `src/auth.ts`: Better Auth, built per request on the caller's `Database`. It signs in and out and sets passwords. Sign-up and asking for a reset are off
- `src/dialect.ts`: lets Better Auth query through that connection. It has no transactions
- `src/accounts.ts`: what an admin does to an account, each in one transaction. SQL stays in `packages/db/src/queries/`
- `src/password-links.ts`: one-time links. The token is hashed the way Better Auth expects, so check the tests here after upgrading it
- `src/api-keys.ts`: makes a key for an account and finds the account behind one. Import it as `@repo/auth/api-keys` in the API, which then does not bundle Better Auth
- `scripts/create-admin.ts`: `pnpm run admin:create`. It writes to the database, because no admin exists yet to authorise a request
- Nothing here sends email. A project that wants to sends the link `inviteUser` and `renewPasswordLink` return
- Tests run against a PostgreSQL container and need Docker
