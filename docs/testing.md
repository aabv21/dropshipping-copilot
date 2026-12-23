# Testing

`pnpm test` runs Vitest with two projects:

| Project | Environment | Files |
|---|---|---|
| `app` | jsdom | `src/**/__tests__/*.test.ts(x)` |
| `node` | Node | `scripts/**/__tests__/*.test.ts`, `supabase/functions/**/__tests__/*.test.ts` |

- Write the test first and watch it fail for the right reason.
- Tests run with every optional key missing, because that is how the app works by default.
- Test data is fictional: `example.com` emails, invented products and amounts.
