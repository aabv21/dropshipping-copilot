# Owner's runbook

What only the owner does, and how. Run the commands from the repository.

**Every command acts on one project, and prints it first (`Target: …`). Read that line.** By default it is the one in `.env.local`, which `pnpm env:local` fills with the local database. For another project, set `VITE_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in the terminal. That key skips every rule: never save it in the repository, never paste it in a chat.

## Invite someone

```bash
pnpm invite add ana@example.com --note "beta tester"
pnpm invite list
pnpm invite remove ana@example.com
```

- The person opens the app, writes that email, and gets a code. No password exists.
- Removing an invitation stops a new account. One that already exists stays open.
- Someone who deletes their account loses the invitation too, because it holds their email. To come back they need a new one.

## Give premium

```bash
pnpm premium grant ana@example.com --note "early supporter" --until 2027-01-01
pnpm premium revoke ana@example.com
```

The person needs an account first. Without `--until` it doesn't end. It opens the full report in `.xlsx`; the rest of the app is the same for everyone. The person can read the note in the file they download, so keep it polite.

## Turn off an outside source

The dollar rate is the only one today. In the SQL editor:

```sql
select cron.unschedule('exchange-rates');
```

Rates already stored stay. After five days the app says there is no rate, stops suggesting a budget, and everything else works the same. To turn it back on:

```sql
select cron.schedule('exchange-rates', '17 */6 * * *', 'select private.sync_exchange_rates()');
```

To see how the last runs went: `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;`

## Before the first real person

Nothing is published yet. The hosted project needs these, and none can be checked locally:

- `hook_invited_only` turned on as the "before user created" hook. The migrations create the function, but the switch is a setting. Without it nobody uninvited gets in, but they read a generic error instead of "this email has no invitation".
- In the email settings: **confirm the email, on** (without it, whoever knows an invited email gets in without proving it is theirs); a code of 6 digits, the only length the app accepts, that lasts one hour; and 60 seconds between emails, the wait the app shows.
- An email service of its own, and the two email templates in `supabase/templates/`.
- The address of the app in the sign-in service's list of allowed addresses.
- Optional: Google sign-in, and Cloudflare Turnstile (`VITE_TURNSTILE_SITE_KEY` in the app, its secret in the sign-in service). The Google button appears by itself once it is on.
