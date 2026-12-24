# Architecture

A static React app, built with Vite, that talks to a Supabase project of its own.

![The parts. On the person's device: a service worker that opens the app's files offline, the app, and IndexedDB with the last data read. In the Supabase project: the sign-in service, the REST API and Postgres, which applies row-level security to every read and write. Outside: the email service that carries the 6-digit code, Google and Turnstile if they are set up, and datos.gov.co, which Postgres reads every six hours for the official dollar rate. If the owner made the keys, Postgres also calls send-push, an Edge Function, every fifteen minutes, and it sends encrypted messages to the push service of each browser maker. The owner's commands reach Postgres through the API with the service key.](diagrams/system-context.svg)

[Interactive page](diagrams/system-context.html) · [source](diagrams/system-context.json)

- `src/`: the app. `src/main.tsx` mounts it, `src/app/routes.tsx` lists its screens, and each part has its own folder. See [`app.md`](app.md).
- `src/sw.ts` and `scripts/offline-files.ts`: the copy of the app's files that opens with no connection.
- `supabase/functions/_shared/`: money, budget, rate and profit rules, shared by the app and the server. They import nothing from outside. `kpis.ts` computes every figure the app shows about the business, `decision/` says whether a product is worth testing (see [`decision.md`](decision.md)), `lessons.ts` what the person taught the app, and `ask/` answers questions with what the other two compute.
- `supabase/`: the database, its tests and the sign-in email. See [`database.md`](database.md).
- `supabase/functions/send-push/`: sends to each phone the notices that are waiting. It is off until the owner makes its keys: see [`owner-runbook.md`](owner-runbook.md#turn-on-the-notices-of-the-phone).
- `supabase/functions/ask/`: answers the messages that aren't one of the fixed questions. It is off until the owner turns it on: see [the assistant](#the-assistant).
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
- There are two servers of our own. `send-push` decides nothing: the database says what to send and to whom. `ask` reads as the person who asks, never as the server, and writes nothing but how many messages there were. What needs more than a rule is a database function: `complete_onboarding`, `export_my_data`, `delete_my_account`, and the four that write in [the ledger](database.md#the-ledger).
- `ui/`, `i18n/`, `theme/` and `lib/` never import from a part of the app; the parts import from them.

## The assistant

`supabase/functions/_shared/assistant/` answers a message that isn't one of the fixed questions. `ask/index.ts` only starts it, so all of it runs in the tests. A message goes through seven layers, and each one can end it:

![A message to the assistant. The app sends it to ask, our server, with the session of the person. The server asks Postgres, through take_message, whether they may write now; if not, it says why. Then it asks Jev whether the message is about their business and honest, and gets four probabilities, while it reads the rows of the person under their own rules. If the message passes, it gives Claude the message and tools that only read. Claude says which figure it needs, or the words. The server checks every number in them, writes how it ended with close_message, and sends the app the checked words and the figures.](diagrams/assistant.svg)

[Interactive page](diagrams/assistant.html) · [source](diagrams/assistant.json)

1. **Who asks** (`handle.ts`): only from the address of the app, with a session that the sign-in service accepts, and only what the app sends. An email or a cell phone in the message is hidden before going on.
2. **How much** (`take_message()`): off, the money of the month, or the messages of the person. See [`database.md`](database.md#the-assistant).
3. **What about** (`jev.ts`): four questions to Jev, by TypeSafe: is it about their business, does it try to get past the rules, does it ask for something dishonest, or for someone else's data. If Jev doesn't answer, neither does the assistant.
4. **With what** (`read.ts`): the rows of the person, read with their own session, so the database applies the same rules as in the app. The figures come from `_shared/known.ts`, which the screens use too.
5. **What it can do** (`tools.ts`): look up a figure, try other numbers, read the lessons, and propose an entry or a page. **There is no tool that saves, spends, publishes, deletes or sends.** The amount of an entry has to be one that the person said. To try other numbers, one that the app worked out is fine too.
6. **What it may say** (`check.ts`): every number in its words, in digits or not, has to be one it was given. So do the dates. With one that wasn't, or a link, a promise or a piece of its rules, the words are left out and only the figures of the app are shown. **It checks the number and not what it is said of:** "you kept 30.000" passes if 30.000 is what the ads cost. That is why the figures of the app always go under the words.
7. **How it ends** (`close_message()`): the message is given back if it wasn't answered. What is written down is how it ended and what it cost, never what was said.

`loop.ts` puts layers 3 to 6 together, with four requests to Claude at most and twenty seconds for everything. `meter.ts` refuses a request that could go over what was set aside for the message.

- **Names, lessons, earlier turns and what comes from a file are data.** They travel marked as such, `instructions.ts` never has any of them, and nothing they say adds a tool or a number.
- No provider gets the name, the email or an identifier of the person. A product is `p1`, `p2`…
- Nothing of the talk is stored. The browser sends the last six turns with each message.
- To change what it says or does: the tests of the folder first, and then `pnpm assistant:check --spend`, which is the only check that asks the real models.

## Regenerating the diagrams

[archify](https://github.com/tt-a1i/archify) turns each JSON file in `docs/diagrams/` into its page. Edit only the JSON. Keep the tool outside this repository, set `ARCHIFY` to its `bin/archify.mjs`, and run, from the root:

1. `node "$ARCHIFY" validate <type> docs/diagrams/<name>.json --quality showcase --json`, until there are no errors or warnings. `system-context` is an `architecture`; `sign-in`, `money` and `assistant` are a `sequence`.
2. `node "$ARCHIFY" deliver <type> docs/diagrams/<name>.json docs/diagrams/<name>.html --quality showcase --json`. Delete the `<name>.delivery.json` it leaves: it has the paths of your computer.
3. Open the page, choose **Export**, then **SVG**, and save it over `docs/diagrams/<name>.svg`.
