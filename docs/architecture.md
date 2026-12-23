# Architecture

A static React app, built with Vite, that will talk to a Supabase project of its own.

- `src/app/`: the root component. `src/main.tsx` mounts it.
- `supabase/functions/_shared/`: money, budget and rate rules, shared by the app and future server functions. They import nothing from outside.
- `supabase/`: the database, its tests and the sign-in email. See [`database.md`](database.md).
- `scripts/`: repository tooling and the owner's commands, run directly by Node.

Two rules shape everything else:

1. **Free first.** Every outside service is optional. With its key missing, the feature offers a manual path instead of an error.
2. **Code owns the money.** Amounts, limits and verdicts are computed by tested functions, never by a model.
