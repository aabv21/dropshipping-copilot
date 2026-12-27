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

Who asked to be told when Premium is ready, in the SQL editor:

```sql
select u.email, p.premium_interest_at from public.profiles p join auth.users u on u.id = p.user_id
where p.premium_interest_at is not null order by p.premium_interest_at;
```

## Turn the assistant on or off

The assistant answers any question and writes ads, and each time costs money. It is off until you say how much it may cost in a month, for everyone together:

```bash
pnpm assistant on --cap 5      # at most 5 dollars a month
pnpm assistant status          # how many messages, sets of ads and photos this month, and about how much they cost
pnpm assistant off             # nobody can write to it from this moment; the limit stays saved
```

The first time, before turning it on:

1. Make a key in TypeSafe and one in Anthropic, and set in both pages the most they may charge.
2. Put the keys and the address of the app, with no slash at the end, in `.env.ask`, which git ignores: `TYPESAFE_API_KEY`, `ANTHROPIC_API_KEY` and `APP_ORIGIN`.
3. Try it with the real providers: `node --env-file=.env.ask scripts/assistant-check.ts --spend`. It asks 230 messages about a made-up business, and passes if it answers what it should and nothing else. With no `--spend` it only says what it may cost. Then the same with `--drafts --spend`: it has the ads of ten made-up products written, and shows them. The command checks what they may not say; whether they are good ads, you have to read. And with `--photos <folder> --spend`: it says what product it sees in each `.jpg` of that folder. Use some twenty photos of yours, with no people in them: they go to Anthropic.
4. Read what `/privacy` says about it (`privacy.assistant` in `src/i18n/`), with whoever helps you with the law: from here on, two companies outside the country read those messages, and what each person says of their product. One of them also sees the photos they ask about. What each company keeps, and for how long, is in its own terms.
5. Publish it: `pnpm supabase secrets set --env-file .env.ask` and `pnpm supabase functions deploy ask draft photo`. Then delete the file.

- Near the limit it stops by itself, and starts again the next month. The app goes on with the questions it answers for free.
- Each person has 100 messages a month, 500 with premium, and at most 60 tries a day. It writes ads 2 times a month, 20 with premium, and at most 10 tries a day. It says what is in 10 photos a month, 100 with premium, and at most 20 tries a day.
- Nobody uses more than a fifth of the limit in a month, or two fifths with premium: with 5 dollars, 1 dollar each, or 2. If you are the only one, count on that when you choose the limit.
- The cost comes from what the providers say they used. When one doesn't answer, it counts the most it could be. Compare it with their bill from time to time, and set a limit in their pages too.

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

## Turn on the notices of the phone

They cost nothing and need no account anywhere. Until this is done the app doesn't offer them, and everything else works the same.

1. Make the keys, once: `pnpm push:keys mailto:<your email>`. It leaves them in `.env.push`, which never enters the repository. Keep a copy in your password manager: with new keys, every device stops getting notices until its person turns them on again. The browser makers can see that address, so use one meant for this.
2. Publish the function with its four settings: `pnpm supabase secrets set --env-file .env.push` and `pnpm supabase functions deploy send-push`.
3. In the SQL editor, tell the database where it is. The secret is the `PUSH_SECRET` of `.env.push`:

   ```sql
   select vault.create_secret('https://<project>.supabase.co/functions/v1/send-push', 'push_url');
   select vault.create_secret('<PUSH_SECRET>', 'push_secret');
   ```

4. Build the app with the public key, which the command printed: `VITE_PUSH_PUBLIC_KEY`.

To turn them off: `delete from vault.secrets where name in ('push_url', 'push_secret');`. To see how the last runs went, look at `cron.job_run_details` as above. The function writes down only how many it sent.

## Let shops tell their sales

It has no key and no cost of its own, and only people with premium can use it. Until the function is published, a shop that is connected hears nothing back and the last step of the screen keeps waiting. The file of Shopify works the same without it.

1. Publish it: `pnpm supabase functions deploy shopify`. `verify_jwt` is off for it in `supabase/config.toml`, because Shopify has no account here: it signs with the key of each shop.
2. Before offering it, connect one real shop and send a test of each notice from Shopify. Check that the signature is accepted, and that the test doesn't leave an order: what Shopify says of its tests was read in its documentation, never seen.

To stop it for everyone: `pnpm supabase functions delete shopify`. To see how it goes, look at the log of the function: it has one word for each notice. Many `refused` in a row are somebody trying, or a key copied badly.

## Let people bring what Meta spent

It costs nothing, and only people with premium can use it. Until the function is published, the screen says that it couldn't reach Meta. The file of Meta works the same without it.

1. Make a secret, once, and put it with the address of the app, with no slash at the end, in `.env.meta`, which git ignores: `printf 'META_SECRET=%s\nAPP_ORIGIN=https://<the app>\n' "$(openssl rand -hex 32)" > .env.meta`.
2. Publish it: `pnpm supabase secrets set --env-file .env.meta` and `pnpm supabase functions deploy meta`. `verify_jwt` is off for it in `supabase/config.toml`, because the schedule has no account: it says the secret. People are asked for their session by the function itself.
3. In the SQL editor, tell the database where it is, so that it reads by itself every three hours. Then delete the file:

   ```sql
   select vault.create_secret('https://<project>.supabase.co/functions/v1/meta', 'meta_url');
   select vault.create_secret('<META_SECRET>', 'meta_secret');
   ```

4. Before offering it, connect your own ad account and compare a week with Meta's page: what each ad spent, and the chats. How Meta answers was read in its documentation, never seen. Check above all that:
   - a new app of Meta can be given to a system user, and its key made with only `ads_read`;
   - the app accepts that key, because it asks Meta what the key can do with the key itself;
   - an account in pesos has the right amounts, and an ad that was deleted is there too;
   - the names of the first step (`meta.make.` in `src/i18n/es.ts`) are the ones that Meta shows.

To stop reading by itself: `delete from vault.secrets where name in ('meta_url', 'meta_secret');`. To stop it for everyone: `pnpm supabase functions delete meta`. The log of the function has one word for each reading. Meta keeps each version of its address for about two years: the one in use is in `supabase/functions/_shared/meta/graph.ts`.

## Publish it for the first time

Nothing is published yet. In this order, because each step needs the one before. Steps 1 to 4 can't be checked locally, and step 5 checks them.

### 1. The database

1. Create the project, in the country that the privacy page will say.
2. `pnpm supabase link --project-ref <project>` and `pnpm supabase db push`.
3. Wait for the first dollar rate, up to six hours, or ask for it in the SQL editor: `select private.sync_exchange_rates();`.

### 2. Who gets in

- `hook_invited_only` turned on as the "before user created" hook. The migrations create the function, but the switch is a setting. Without it nobody uninvited gets in, but they read a generic error instead of "this email has no invitation".
- In the email settings: **confirm the email, on** (without it, whoever knows an invited email gets in without proving it is theirs); a code of 6 digits, the only length the app accepts, that lasts one hour; and 60 seconds between emails, the wait the app shows.
- An email service of its own, and the two email templates in `supabase/templates/`.
- The address of the app in the sign-in service's list of allowed addresses.
- Optional: Google sign-in, and Cloudflare Turnstile (`VITE_TURNSTILE_SITE_KEY` in the app, its secret in the sign-in service). The Google button appears by itself once it is on.

### 3. What the person has to know

- The privacy page (`src/privacy/`) read and approved by the owner, better with a lawyer. To check in it: who answers for the data, with their name; the country where the project keeps it; how long the backups of the hosting plan last, because the page says that deleting an account erases everything at once; and how each person agrees to it.
- The terms of use (`src/privacy/TermsScreen.tsx`, `terms.*` in `src/i18n/`), read and approved the same way. To check in them: who offers the app, with their name; from what age it can be used; which law applies and where a complaint goes; and whether "as it is" is enough for people who pay, the day someone does.
- `VITE_CONTACT_EMAIL` in the app: an address meant for this, because everyone sees it. The page shows whom to write to only when it is set.

### 4. The app

Any host of static files works, if its free plan allows a business. Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` of the project, plus the optional values above, and publish `dist/`. The host has to:

- Use `https`. Without it there is no camera, no offline use and no notices.
- Answer with `index.html` when an address isn't a file, like `/money`.
- Never keep `index.html` and `sw.js` in a cache, or people stay on an old version.
- Send with every file the headers of `hostHeaders`, in `vite.config.ts`, with the address of the project in `connect-src`. They stop a page from loading or sending anything elsewhere. `pnpm preview` sends them too, so the tests in a browser run with them.

For the notices of the phone, follow the section above.

### 5. Compare the names of Meta

Meta changes the names of its options, and nobody has compared these with its page yet. Open Meta's ads in Spanish, press "Crear", and follow **Ponlos en Meta** in the app with any product, without publishing. If a name is different, change it in `src/i18n/es.ts`: the ones that are picked start with `camp.meta.`, and the labels with `camp.put.`.

### 6. Check it on real devices

Invite yourself (`pnpm invite add`), and do this on an iPhone and on an Android phone. The automatic tests cover Chrome and the engine of Safari, but not a real phone: its camera, its notices and the app added to the home screen are only seen there.

| Do this | It should |
|---|---|
| Ask for the code | arrive in under a minute, in your language, and not as spam |
| Try an email without an invitation | say that it has no invitation |
| Sign in with Google, if it is on, also from the installed app | get in, and stay in the installed app |
| Install the app from the browser's menu | open without the browser's bar, with its icon |
| Look at a product with the camera | open the camera of the phone, and show the photo the right way up |
| Turn on airplane mode and open the app | open with the last data, and say from when it is |
| Turn on the notices, and close the app with a test close to its limit | show the notice within 15 minutes, outside the quiet hours, and open the test |
| Download the report | open in the phone's app for spreadsheets |
| Open the app the next day | have the dollar rate of the day |
| Delete the account, and sign in again | say that it has no invitation |

Then invite the first person.
