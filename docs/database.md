# Database

Postgres, on Supabase. Everything is built from `supabase/migrations/`, in order.

## Tables

| Table | What it holds | A signed-in person can |
|---|---|---|
| `profiles` | one row per account: settings, tastes, monthly test budget | read their row; change the listed settings |
| `invitations` | emails allowed to create an account | nothing |
| `entitlements` | premium access: a grant by the owner, a purchase, or both | read their row |
| `exchange_rates` | the official dollar rate of each day | read all |

Rules that aren't obvious from the columns:

- **Money is whole numbers in minor units** (pesos have no cents, dollars have two), next to its currency. Never a decimal.
- `profiles.country` and `main_currency` accept one value each for now. Adding a country means a migration, and rates for its currency.
- A niche can't be liked and refused at once, and the loss allowed per test can't pass the monthly budget.
- `onboarding_completed_at` is set only by `complete_onboarding()`, which refuses with `budget_required` when there is no budget.

## Accounts

- **By invitation.** The sign-in service calls `hook_invited_only` before it creates an account and refuses unknown emails with `not_invited`. Triggers ask for the same when an account is created or changes its email, in case the hook is switched off. Removing an invitation doesn't close an account that already exists.
- **No passwords.** A trigger drops any password. Without it, someone who knew an invited email could sign up first with their own password, and get in with it once the invited person confirmed the account.
- `handle_new_user` creates the profile with the account. Deleting the account deletes everything of theirs.
- **Taking the data away.** `export_my_data()` returns every row that belongs to the person. It finds the tables by their `user_id` column, so a new table is included with nothing to add.
- **Deleting the account.** `delete_my_account()` erases the account, everything of theirs, and the invitation, because it holds their email. It asks for a sign-in less than ten minutes old and refuses with `reauth_required` otherwise, so a phone left unlocked isn't enough.

## The dollar rate

Every six hours the database reads the official rate (TRM) from Colombia's open data, with no key: `private.sync_exchange_rates()`, scheduled with `pg_cron`. It stores the last ten published rows, one per day, so a few failed runs leave no gap. A failed run stores nothing and shows in `cron.job_run_details`.

An amount in dollars uses the rate of its own day, or the latest of the five days before it. With none, the app says there is no rate. A new database has no rates until the first run; to start one by hand, run `select private.sync_exchange_rates();` in the SQL editor.

## Adding a table

1. Write its tests, including what another person must not see.
2. Enable row-level security, `revoke all from anon, authenticated`, then grant only what is needed, plus `service_role`. A table with a `user_id` must let its owner read it, and must be erased with the account (`references auth.users on delete cascade`). `account.test.sql` fails otherwise.
3. Bound every text column, and index every foreign key.
4. Run `pnpm db:reset && pnpm db:test && pnpm db:lint && pnpm db:types`.
