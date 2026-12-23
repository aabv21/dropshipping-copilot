# Architecture

A static React app, built with Vite, that will talk to a Supabase project of its own.

- `src/app/`: the root component. `src/main.tsx` mounts it.
- `scripts/`: repository tooling, run directly by Node.

Two rules shape everything else:

1. **Free first.** Every outside service is optional. With its key missing, the feature offers a manual path instead of an error.
2. **Code owns the money.** Amounts, limits and verdicts are computed by tested functions, never by a model.
