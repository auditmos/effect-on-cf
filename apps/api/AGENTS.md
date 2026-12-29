# API

The REST API serves the `WorkerApi` contract from `@repo/contracts/api`.

- `src/index.ts` selects the live database layer and exports the Worker.
- `src/runtime.ts` assembles the API groups, validation, and HTTP platform services. `Worker.make` builds this graph once per isolate and supplies a fresh scope to each request.
- `src/handlers/users.ts` applies the database layer after the request has decoded. Each users request owns its connection and releases it when the handler finishes. Health and OpenAPI use only the initialized router.
- `src/services/database.ts` reads the typed Hyperdrive binding and calls the shared `connect` factory. A failed acquisition returns the contract's typed 503.

## Commands

```bash
pnpm run dev        # Run locally with cf dev, on port 8787
pnpm run types      # Type-check the app and its tests
pnpm test       # Test the Worker entry and database scope
pnpm run cf-typegen # Regenerate Env types from cloudflare.config.ts
pnpm run deploy:staging  # Build and deploy; or deploy:production
```

Bindings and vars live in `cloudflare.config.ts`. For local Postgres, start the
Docker setup in `packages/db`. `cf dev` connects Hyperdrive to it through
`dev.connectionString`. Set
`CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE` in your shell to
use another database.
