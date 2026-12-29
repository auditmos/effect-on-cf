# MCP Worker

Read the [app guide](README.md) for setup, deployment and tests.

- Tools live in `src/tools/` and call the API through `src/services/api.ts`, never the database
- A tool has a description of when to use it, and schemas for its input, output and error
- User tools stay behind `LOCAL_USER_TOOLS` until callers are authenticated
