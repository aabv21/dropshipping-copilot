# Testing

`pnpm test` runs two of the three Vitest projects:

| Project | Environment | Files |
|---|---|---|
| `app` | jsdom | `src/**/__tests__/*.test.ts(x)` |
| `node` | Node | `scripts/**/__tests__/*.test.ts`, `supabase/functions/**/__tests__/*.test.ts` |

`pnpm test:int` runs the third project, `integration/*.int.test.ts`, against the local database and mailbox: real sign-in, real rules. Each test creates its own `int-…@example.com` accounts and removes them. It refuses any address other than `127.0.0.1`.

`pnpm db:test` runs the pgTAP tests in `supabase/tests/` against the local database. Each file rolls back, so it leaves nothing behind, and must not depend on the accounts already there. `database_audit.test.sql` holds the rules every new table and function has to meet.

- Tests of the app never reach the network. `src/test/profile.ts` has a ready-made person.
- Write the test first and watch it fail for the right reason.
- Tests run with every optional key missing, because that is how the app works by default.
- Test data is fictional: `example.com` emails, invented products and amounts.
