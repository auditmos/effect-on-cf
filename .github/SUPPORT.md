# Support

## Getting Help

### Documentation

- **Project setup**: See `README.md`
- **Contributing**: See `CONTRIBUTING.md`
- **Package docs**: Check the `README.md` or `AGENTS.md` in each package

### Questions

- **GitHub Issues**: For bugs and feature requests
- **GitHub Discussions**: For questions and ideas (if enabled)

## Before Asking

1. Check existing issues for similar questions
2. Read the relevant `AGENTS.md` files
3. Review `.claude/rules/` and `.agents/skills/` for coding patterns

## Reporting Bugs

Include:
- Steps to reproduce
- Expected vs actual behavior
- Environment (OS, Node version, pnpm version)
- Relevant error messages/logs

## Feature Requests

Open an issue with:
- Use case description
- Proposed solution (optional)
- Alternatives considered

## Project Structure

| Path | Purpose |
|------|---------|
| `packages/domain` | Schemas and typed errors |
| `packages/contracts` | HTTP and RPC contracts |
| `packages/db` | Drizzle schema, migrations, queries |
| `packages/cloudflare` | Effect Worker adapter and typed bindings |
| `packages/ai` | AI operations and evals |
| `packages/ui` | React controls and design tokens |
| `apps/api` | REST API Worker |
| `apps/react-app` | React SPA and its RPC Worker |
| `apps/mcp` | MCP Worker |
| `apps/cli` | CLI |
