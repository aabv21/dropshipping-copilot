# Architecture

A static React app, built with Vite, that talks to a Supabase project of its own.

- `src/`: the app. `src/main.tsx` mounts it, `src/app/routes.tsx` lists its screens, and each part has its own folder. See [`app.md`](app.md).
- `src/sw.ts` and `scripts/offline-files.ts`: the copy of the app's files that opens with no connection.
- `supabase/functions/_shared/`: money, budget and rate rules, shared by the app and future server functions. They import nothing from outside.
- `supabase/`: the database, its tests and the sign-in email. See [`database.md`](database.md).
- `scripts/`: repository tooling and the owner's commands, run directly by Node.

Two rules shape everything else:

1. **Free first.** Every outside service is optional. With its key missing, the feature offers a manual path instead of an error.
2. **Code owns the money.** Amounts, limits and verdicts are computed by tested functions, never by a model.
