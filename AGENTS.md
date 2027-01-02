# Working in this repository

For people and AI agents. `CLAUDE.md` only points here.

## Project

A web app that helps dropshipping sellers choose products, test them with a loss limit, and see their real profit. See [`README.md`](README.md).

## Commands

| Command | What it does |
|---|---|
| `pnpm dev` | the app at `http://127.0.0.1:5273` |
| `pnpm typecheck` / `pnpm lint` / `pnpm test` / `pnpm build` | the checks CI runs |
| `pnpm check:supply-chain` | fails if the dependency policy was weakened |
| `pnpm test:int` | tests against the local database, after `pnpm db:start` and `pnpm env:local` |
| `pnpm e2e` | the whole app in Chrome, as a phone and a computer, and in Safari's engine, as an iPhone; needs the same two |
| `pnpm db:start` / `db:stop` / `db:reset` | the local database, needs Docker |
| `pnpm db:test` / `db:lint` | database tests and checks |
| `pnpm db:types` | regenerates `src/lib/database.types.ts`; run it after every migration |
| `pnpm env:local` | writes `.env.local` from the running local database |
| `pnpm invite add\|remove\|list` | who may create an account |
| `pnpm push:keys <contact>` | makes the keys of the notices on the phone, once, in `.env.push` |
| `pnpm premium grant\|revoke <email>` | premium access given by the owner |
| `pnpm app:publish [--dry-run]` | builds with `.env.publish` and puts the app on Cloudflare; only the owner runs it, except with `--dry-run` |
| `pnpm data:copy [--local] [folder]` | keeps on the computer a copy of everyone's data, outside the repo |
| `pnpm assistant on\|off\|status` | turns the assistant on, with the most it may cost in a month, or off |
| `pnpm shop:notice <address> <key> <what>` | sends a made-up order of a shop to the local app |
| `pnpm assistant:check` | tries the assistant with the real providers, the ads it writes with `--drafts`, or what it sees with `--photos <folder>`; it costs money, so it asks for `--spend` |

## Where things live

| Path | What |
|---|---|
| `src/app/` | the root component, the routes, the menu and the update notice |
| `src/auth/`, `src/onboarding/`, `src/home/`, `src/budget/`, `src/more/`, `src/profile/`, `src/account/`, `src/plan/`, `src/privacy/` | one folder per part of the app: its screens and its data |
| `src/ledger/`, `src/orders/`, `src/products/` | the Money place: the entries of each month and the panel that records anything, the orders, and what both are about |
| `src/ask/` | asking the app from any screen, by text or voice, and its answers |
| `src/import/` | orders, expenses and ads from a file: reading it, understanding its columns, and saying what it will bring |
| `src/shop/` | the shop that tells its sales: connecting it step by step, what only the person can answer of its sales, how it goes, and closing it |
| `src/meta/` | what is spent on Meta: connecting the ad account step by step, what each ad is, the days when Meta and the person don't agree, and closing it |
| `src/numbers/` | the figures and the charts, for Home and for the Numbers part of Money |
| `src/market/` | the products a person is thinking of selling: the radar that lists them, the lists of ideas they paste, the guided check and its answer |
| `src/lessons/` | what the app learned from the person: what it offers to learn, where it counted, and the list to change it |
| `src/campaigns/` | the ads of a product: what they are made of, the three texts and those of the assistant, the video, when to stop, and which one sells |
| `src/trials/` | the tests of those products with ads: starting one, how it goes, stopping it and how it went |
| `src/notices/` | what needs attention: the list, how many are new, and choosing what to be told |
| `src/time/` | the time worked: the timer, the panel that records it and its data |
| `src/reports/` | the `.csv` and `.xlsx` files: what they have, and how each is written |
| `src/i18n/` | every text on screen, in `en.ts` and `es.ts`; `dates.ts` names and moves days and months |
| `src/theme/` | `tokens.css` has every color and size; `app.css` has every style |
| `src/ui/` | pieces used by more than one part, like the ruler that measures money |
| `src/lib/` | the database client, the saved session and the offline data |
| `src/sw.ts` | the service worker: the app's own files, offline |
| `src/test/` | test setup and shared examples |
| `src/lib/database.types.ts` | generated from the database, never edited by hand |
| `scripts/` | repository tooling and the owner's commands, run with `node scripts/<name>.ts` |
| `integration/` | tests against the local database |
| `e2e/` | tests of the built app in a browser |
| `docs/diagrams/` | the diagrams; edit only the `.json` |
| `supabase/migrations/` | the database, one file per change |
| `supabase/functions/_shared/` | money, budget, rate and profit rules used by the app and the server; `decision/` says whether a product is worth testing; `ask/` answers questions with them; `campaign/` writes, checks and compares ads; `known.ts` joins the rows of a person into what those rules need; `readAll.ts` reads every page of a list |
| `supabase/functions/_shared/assistant/` | the assistant: who may ask, what it may do, and what it may say |
| `supabase/functions/_shared/photo/` | what product is in a photo |
| `supabase/functions/ask/`, `supabase/functions/draft/`, `supabase/functions/photo/` | the servers that start it: for a message, for the ads of a product, and for a photo |
| `supabase/functions/_shared/shop/` | what a shop says: reading an order, sharing its total among its products, and who may tell one |
| `supabase/functions/shopify/` | the server that listens to the shops |
| `supabase/functions/_shared/meta/` | what Meta says: asking it with a key that can only read, and what is done with the answer |
| `supabase/functions/meta/` | the server that asks Meta, for a person or on its schedule |
| `supabase/functions/send-push/` | the server that sends the notices to the phones |
| `supabase/tests/` | database tests, in pgTAP |
| `supabase/templates/` | the sign-in email, in Spanish and English |

## Guardrails

- **Free first.** The app must be complete with no outside service connected. Build the manual path before the integration, and keep the integration off by default.
- **It supports, it doesn't run the business.** Nothing in it takes orders, answers customers, buys from suppliers or publishes.
- **It reads as anyone's.** Its searches, currency and rate are Colombia's, the only country for now, but the texts say "your country". Name it only in what the person copies or sends, in what the assistant is told, and in the law of the privacy page. `src/i18n/__tests__/i18n.test.tsx` checks the texts.
- **Money is whole minor units.** Read it with `parseAmount`, write it with `formatMoney`, and never round what a person typed.
- **The ledger only grows.** A fix is a reversal plus a new entry, through `correct_entry`. Totals add `main_minor` and come from `kpis.ts`.
- **Never invent a number.** If a value is missing, the screen says so. Every figure shows where it comes from.
- **Never spend, publish or delete** on a person's behalf without their explicit confirmation.
- Secrets never enter the repository. Only `VITE_*` values reach the browser, and none of them is a secret.
- Every table: row-level security, `revoke all` first, then only the grants a person needs. The service key never appears under `src/`.
- No passwords, ever. The database drops them (`supabase/migrations/20261223170050_no_passwords.sql` says why).
- No amounts, emails or messages in logs. Test emails use `example.com`.
- Never weaken `pnpm-workspace.yaml`. No dependency for what the platform or a few lines can do.

## Conventions

- TypeScript only, strict, ESM, with file extensions in imports. No `.js` or `.mjs` sources.
- Everything in English, except the Spanish catalog and email text.
- Tests sit in `__tests__/` next to the code, and are written first.
- Comments say why, not what. A deliberate simplification gets one `NOTE:` line with its limit and the way out.
- Look up anything keyed by outside text in a `Map`, never in a plain object.
- No text in a component: add a key to `en.ts` and `es.ts`, and use `t()`.
- Styles use the tokens. `--accent` is the color each person picks: only for the figure a card is about, and for what they keep. A limit is in the color of the text, and only what was lost has stripes.
- Lint exceptions live in `eslint.config.ts`, never inline.

## Docs to update with each kind of change

| Change | Update |
|---|---|
| A command, folder or guardrail | this file |
| Something a person can see or do | `README.md` |
| A new part, or how parts talk | `docs/architecture.md` |
| Languages, themes, offline use or updates | `docs/app.md` |
| When a product is worth testing | `docs/decision.md` |
| A table, column, policy or database function | `docs/database.md` |
| How tests run | `docs/testing.md` |
| Something only the owner does | `docs/owner-runbook.md` |
| CI or dependency policy | `CONTRIBUTING.md` |

## Branches and pull requests

- `main` and `develop` are protected. Work on a branch and open a pull request into `develop`. The owner merges.
- **One pull request for each block of work, and one commit for each milestone in it.** Don't open one for each task: add to the one that is open.
- **Don't wait for a merge.** If the previous pull request is still open, branch from it and use its branch as the base. When it is merged, move yours: `git rebase --onto origin/develop <last commit of the previous branch>`.
- Conventional Commits. **No AI attribution** in commits or pull requests: no `Co-Authored-By`, no "Generated with".

## Definition of done

`pnpm typecheck && pnpm lint && pnpm test && pnpm build` pass, `pnpm db:test && pnpm db:lint && pnpm test:int` too if the database changed, `pnpm e2e` if a screen changed, the docs above are current, and the change was seen working.
