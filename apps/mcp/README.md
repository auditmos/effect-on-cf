# MCP Worker

Install workspace dependencies with `pnpm install` and start the
[local Postgres database](../../packages/db/README.md#change-the-schema).
Run these commands from the repo root in separate terminals.

```sh
pnpm run dev:api
pnpm run dev:mcp
```

Both scripts run `cf dev`. The API connects to the docker-compose database
through `dev.connectionString` in `apps/api/cloudflare.config.ts`.

Connect a Streamable HTTP MCP client that supports protocol revision
`2026-07-28` to `http://127.0.0.1:8788/mcp`. The Worker calls the API
at `http://127.0.0.1:8787` by default. Set `API_URL` in `apps/mcp/.dev.vars`
if your API runs on a different port. The contract supplies the `/api` prefix.

- `health` returns the API status and timestamp. It needs no key.
- `get_project` accepts a numeric `id` and returns the matching project.

`get_project` needs an API key, which an admin creates in the panel on **Users**. Set the
client to send the header `Authorization: Bearer <key>`. The Worker passes it on to the
API, which decides what the key's user may do. The Worker keeps no key itself. A client
that cannot send a header can list the tools and call `health` only.

The Worker builds the router, tool registrations, and generated API client
once per isolate. Each MCP POST runs in its own scope. Tool arguments are
validated before the API call, and the call has a 10-second deadline. The
API owns database connections.

## Deployment

Bind a domain with `pnpm run init-project`, or set `API_URL` for the environment in
`apps/mcp/cloudflare.config.ts` to the deployed API origin. Sign in once with
`cf auth login`, then run `pnpm run deploy:staging:mcp` or
`pnpm run deploy:production:mcp` from the repo root.

## Tests

```sh
pnpm exec bun test apps/mcp/test
pnpm run --filter mcp types
pnpm run --filter mcp build
```

The protocol tests call the Worker with Effect's `McpClient` and a fake API.
The `cf dev` smoke test launches the real Worker against a local API
fixture and checks tool discovery and overlapping calls. It requires the
Node.js version that `cf` supports: 22.23+, 24.22+ or 26.12+.
