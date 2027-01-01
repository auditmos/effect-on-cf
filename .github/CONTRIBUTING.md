# Contributing to Effect on Cloudflare

Thanks for your interest in contributing!

## Setup

Node.js (the version in `.node-version`), pnpm 12, and Docker for the database tests.

```bash
pnpm install    # also installs Bun and the git hooks
pnpm run build
```

## Code Style

- Use TypeScript and follow the existing patterns; the `projects` example is the model for a new feature
- `pnpm lint:fix` formats and fixes what Biome can

## Working with coding agents

| File | Role |
|------|------|
| `AGENTS.md` | Project-wide context: commands, architecture, where code goes |
| `.agents/skills/`, `.claude/skills/` | Project rules and Effect references |

## Checks

CI runs these on every pull request, in this order, and all must pass:

```bash
pnpm peers check    # no unmet peer dependency
pnpm lint:ci        # Biome
pnpm run build      # packages, then apps
pnpm run types      # tsc in every package
pnpm run db:check   # migration history
pnpm test           # Bun test, with Docker running
pnpm knip           # no unused files, dependencies or exports
```

## Pull Requests

1. Fork the repository
2. Create a feature branch (`git checkout -b feature/my-feature`)
3. Make your changes and run the checks above
4. Commit with a [Conventional Commits](https://www.conventionalcommits.org/) message: `feat:`, `fix:`, etc. (see `.github/workflows/release.yml` for the version-bump mapping)
5. Push and open a PR. Describe your changes and attach a screenshot if you changed the UI.
