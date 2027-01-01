# MCP Worker

Read the [app guide](README.md) for setup, deployment and tests.

- Tools live in `src/tools/` and call the API through `src/services/api.ts`, never the database
- A tool has a description of when to use it, and schemas for its input, output and error
- A tool acts with its caller's API key, which `src/services/api.ts` passes on. Never give this Worker a key of its own
