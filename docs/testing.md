# Testing

`pnpm test` runs two of the three Vitest projects:

| Project | Environment | Files |
|---|---|---|
| `app` | jsdom | `src/**/__tests__/*.test.ts(x)` |
| `node` | Node | `scripts/**/__tests__/*.test.ts`, `supabase/functions/**/__tests__/*.test.ts` |

`pnpm test:int` runs the third project, `integration/*.int.test.ts`, against the local database and mailbox: real sign-in, real rules. Each test creates its own `int-…@example.com` accounts and removes them. It refuses any address other than `127.0.0.1`.

`pnpm e2e` runs `e2e/*.spec.ts` in real browsers, against the built app and the local database. Each test runs three times: in Chrome as a phone and as a computer, and in the engine of Safari as an iPhone. `--project=safari` runs only the last one. The first time, install them with `pnpm exec playwright install --only-shell chromium webkit`. In Safari's engine a test can't answer in place of a server while the service worker is there, so those tests turn it off (`NO_WORKER`); and what only Chrome's tools can do is skipped, with its reason. `checkScreen()` looks at any screen in light and dark for serious accessibility problems, and at 320 px, with normal and doubled text, for anything cut off: **call it on every new screen.** Stop `pnpm dev` first: both use the same port.

When one fails on GitHub, the run keeps for 7 days what the browser saw: download `e2e-failures` from its page and open a trace with `pnpm exec playwright show-trace <trace.zip>`. The repository is public, and so is that file, so a test never uses a real person or a real key.

`pnpm db:test` runs the pgTAP tests in `supabase/tests/` against the local database. Each file rolls back, so it leaves nothing behind, and must not depend on the accounts already there. `database_audit.test.sql` holds the rules every new table and function has to meet.

- Tests of the app never reach the network. `src/test/profile.ts` has a ready-made person, `src/test/session.ts` signs them in, and `src/test/server.ts` answers for the database, with the same limits and refusals. Its `loseAnswer` does what was asked and cuts the connection before saying so, and `readsHang` leaves every read without an answer.
- `src/test/december.ts` is the month of the approved screens, and `src/test/screen.tsx` opens the app on 23 December 2026. `src/test/workbook.ts` reads an Excel file with `unzip`, so what wrote the file isn't what checks it. `src/test/zip.ts` makes the ones that are read, so no real file, with someone's customers, is ever here.
- `signedIn()` in `integration/` and `arriveSignedIn()` in `e2e/` give a new person, already signed in. Call `removeInvited` at the end.
- Write the test first and watch it fail for the right reason.
- Tests run with every optional key missing, because that is how the app works by default.
- The browser of the tests never lets a page show notices, so `e2e/push.spec.ts` checks what the service worker asks to show. `src/test/device.ts` is a browser that can get them.
- Nothing can be heard in a test. `src/test/voice.ts` is a browser that listens and one that reads aloud, and `e2e/ask.spec.ts` puts its own in place of the real one, which in a test never answers.
- Run `pnpm db:test` and `pnpm test:int` one after the other. The first changes rows of every account and takes it back at the end, so an account that the second is making in that moment breaks it.
- `pnpm preview` sends the security headers that the real host has to send, so a file from a new address fails a test in `e2e/` until `hostHeaders`, in `vite.config.ts`, allows it.
- No test calls a provider. `_shared/assistant/__tests__/sample.ts` answers as Claude and as Jev would, and `integration/assistant.int.test.ts` runs the whole server with them and the local database. Whether the real models do what they should is checked apart, by the owner, with `pnpm assistant:check --spend` and the 230 messages of `cases.ts`, with `--drafts --spend` and the products of `_shared/campaign/__tests__/products.ts`, and with `--photos <folder> --spend` and photos of their own. Those never go in the repository.
- With `withAssistant()`, in `e2e/`, what a page asks goes to the real code of the server, in the test, with the rows of the local database. The switch of the assistant is one for the whole database, so a test there says for its own page whether it is on.
- No real shop takes part. `_shared/shop/__tests__/sample.ts` has a made-up order, with the data of a customer on purpose, and signs it as Shopify does. `integration/shop.int.test.ts` runs the whole server with it. To send one by hand, `pnpm supabase functions serve shopify` and `pnpm shop:notice <address> <key> created 1041`: it only goes to this computer.
- No test calls Meta. `_shared/meta/__tests__/simulated.ts` answers as its documentation says, with keys that work, that could spend and that stopped. `integration/meta.int.test.ts` runs the whole server with it, and `withMeta()`, in `e2e/`, a whole page. Nobody has compared it with the real one yet: the owner does, with [`owner-runbook.md`](owner-runbook.md#let-people-bring-what-meta-spent).
- `src/ask/__tests__/same.test.tsx` compares each figure of the assistant with the one on screen.
- Test data is fictional: `example.com` emails, invented products and amounts.
