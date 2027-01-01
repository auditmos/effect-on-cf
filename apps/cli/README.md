# CLI

From the workspace root, run `pnpm install` and start the [API](../../README.md#api).
Set `API_URL` to the API origin. `--api-url` overrides it. The shared contract
adds the `/api` prefix. Set `API_KEY` to a key an admin created in the panel, on
**Users**: the CLI can do what that user can. There is no flag for it, so it stays out
of the shell history. `health` needs no key.

```sh
export API_URL=http://localhost:8787
export API_KEY=key_...
pnpm exec bun apps/cli/src/index.ts health
pnpm exec bun apps/cli/src/index.ts projects list --json
pnpm exec bun apps/cli/src/index.ts projects get 42
pnpm exec bun apps/cli/src/index.ts projects create --name Apollo --description "To the Moon"
```

`--help`, `--version`, and shell completions work offline. `--json` prints one
schema-encoded response to stdout. Errors go to stderr. Requests have a
10-second deadline. Transient read failures can retry once, and creates send
one request.

| Exit code | Meaning |
| --- | --- |
| 0 | Success |
| 1 | Unexpected failure or incompatible response |
| 2 | Invalid arguments, or `API_URL` or `API_KEY` not set |
| 3 | Project not found |
| 4 | API rejected the request or the key |
| 5 | API unavailable or request timed out |

## Add a command

Put the command in `src/commands/`. Reuse domain schemas for arguments and
flags and call the generated `WorkerApi` client through `src/services/api.ts`.
Use the endpoint's response schema for JSON output.

Run `pnpm exec bun test apps/cli/test` to exercise parsing, request and response codecs,
retries, and deadlines with a fake transport. The suite also launches the CLI
as a subprocess to check output streams and exit codes. Run
`pnpm run --filter @repo/cli types` for types and
`pnpm run --filter @repo/cli build` to create `dist/cli.js` for Bun.
