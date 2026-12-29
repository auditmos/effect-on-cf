# CLI

Read the [app guide](README.md) for commands, exit codes and tests.

- Commands live in `src/commands/` and call the API through `src/services/api.ts`
- Validate every flag with a domain schema, support `--json`, and keep the exit codes stable
- Bun runs the CLI; everything else in the repository runs on Node.js or workerd
