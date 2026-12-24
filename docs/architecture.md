# Architecture

A static React app, built with Vite, that talks to a Supabase project of its own.

![The parts. On the person's device: a service worker that opens the app's files offline, the app, and IndexedDB with the last data read. In the Supabase project: the sign-in service, the REST API and Postgres, which applies row-level security to every read and write. Outside: the email service that carries the 6-digit code, Google and Turnstile if they are set up, and datos.gov.co, which Postgres reads every six hours for the official dollar rate. If the owner made the keys, Postgres also calls send-push, an Edge Function, every fifteen minutes, and it sends encrypted messages to the push service of each browser maker. The owner's commands reach Postgres through the API with the service key.](diagrams/system-context.svg)

[Interactive page](diagrams/system-context.html) · [source](diagrams/system-context.json)

- `src/`: the app. `src/main.tsx` mounts it, `src/app/routes.tsx` lists its screens, and each part has its own folder. See [`app.md`](app.md).
- `src/sw.ts` and `scripts/offline-files.ts`: the copy of the app's files that opens with no connection.
- `supabase/functions/_shared/`: money, budget, rate and profit rules, shared by the app and the server. They import nothing from outside. `kpis.ts` computes every figure the app shows about the business, `decision/` says whether a product is worth testing (see [`decision.md`](decision.md)), `lessons.ts` what the person taught the app, and `ask/` answers questions with what the other two compute.
- `supabase/`: the database, its tests and the sign-in email. See [`database.md`](database.md).
- `supabase/functions/send-push/`: sends to each phone the notices that are waiting. It is off until the owner makes its keys: see [`owner-runbook.md`](owner-runbook.md#turn-on-the-notices-of-the-phone).
- `scripts/`: repository tooling and the owner's commands, run directly by Node.

Two rules shape everything else:

1. **Free first.** Every outside service is optional. With its key missing, the feature offers a manual path instead of an error.
2. **Code owns the money.** Amounts, limits and verdicts are computed by tested functions, never by a model.

## Signing in

![Signing in. The app asks the sign-in service for a code, with the email and the language. The service asks Postgres, through hook_invited_only, whether that email is invited; if not, it answers 403 not_invited. For a new account, Postgres creates the profile and drops any password. The service emails a 6-digit code that lasts one hour. The app sends the code back, receives a session, and reads the person's own profile under row-level security, which decides between the first steps and Home.](diagrams/sign-in.svg)

[Interactive page](diagrams/sign-in.html) · [source](diagrams/sign-in.json)

## From a sale to the profit

![From a sale to the profit. The app saves an order: it is pending money, not income. When the order is marked as delivered, Postgres writes one sale in the ledger on that day, and a refund if it comes back later. Costs go straight to the ledger; correcting one adds a reversal and a new entry. To show a month, the app reads the rows of the period and hands them to kpis.ts, which computes every figure of Home, Numbers and the reports.](diagrams/money.svg)

[Interactive page](diagrams/money.html) · [source](diagrams/money.json)

The rules of the ledger are in [`database.md`](database.md#the-ledger), and what the screens do with the figures in [`app.md`](app.md#money).

## Who decides what

- **The database decides what each person may read and write.** The app only decides what to show. Changing the app in the browser gains nothing.
- The only server of our own is `send-push`, and it decides nothing: the database says what to send and to whom. What needs more than a rule is a database function: `complete_onboarding`, `export_my_data`, `delete_my_account`, and the four that write in [the ledger](database.md#the-ledger).
- `ui/`, `i18n/`, `theme/` and `lib/` never import from a part of the app; the parts import from them.

## Regenerating the diagrams

[archify](https://github.com/tt-a1i/archify) turns each JSON file in `docs/diagrams/` into its page. Edit only the JSON. Keep the tool outside this repository, set `ARCHIFY` to its `bin/archify.mjs`, and run, from the root:

1. `node "$ARCHIFY" validate <type> docs/diagrams/<name>.json --quality showcase --json`, until there are no errors or warnings. `system-context` is an `architecture`; `sign-in` and `money` are a `sequence`.
2. `node "$ARCHIFY" deliver <type> docs/diagrams/<name>.json docs/diagrams/<name>.html --quality showcase --json`. Delete the `<name>.delivery.json` it leaves: it has the paths of your computer.
3. Open the page, choose **Export**, then **SVG**, and save it over `docs/diagrams/<name>.svg`.
