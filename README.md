# Dropshipping Copilot

A web app, for phone and desktop, that helps someone who sells by dropshipping in Latin America decide what to sell, test it with a loss limit, and know whether it really made money. The name is provisional.

**It works with no outside service connected.** The only thing it needs is its own database and sign-in. Automatic market data, AI and store connections are optional extras, switched off by default.

## Status

Foundation in progress. The app installs on a phone or computer, opens with no connection, and shows Home with the test budget, in Spanish and English, light and dark. Signing in from the screen, and the other places, come next.

## Quick start

Needs Node 24, pnpm 11 and Docker.

```bash
pnpm install
pnpm db:start   # the local database
pnpm env:local  # writes .env.local
pnpm dev        # http://127.0.0.1:5273
```

## Documentation

- [`AGENTS.md`](AGENTS.md): how to work in this repository, for people and AI agents.
- [`docs/architecture.md`](docs/architecture.md): the parts and how they fit.
- [`docs/app.md`](docs/app.md): languages, themes, offline use and updates.
- [`docs/database.md`](docs/database.md): tables, rules and who can do what.
- [`docs/local-stack.md`](docs/local-stack.md): the local database, its ports and its emails.
- [`docs/testing.md`](docs/testing.md): what is tested, and how to run it.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): branches, CI and dependencies.

No license: the code is public to read, and all rights are reserved.
