# Architecture

A static React app, built with Vite, that talks to a Supabase project of its own.

![The parts. On the person's device: a service worker that opens the app's files offline, the app, and IndexedDB with the last data read. In the Supabase project: the sign-in service, the REST API and Postgres, which applies row-level security to every read and write. Outside: the email service that carries the 6-digit code, Google and Turnstile if they are set up, and datos.gov.co, which Postgres reads every six hours for the official dollar rate. If the owner made the keys, Postgres also calls send-push, an Edge Function, every fifteen minutes, and it sends encrypted messages to the push service of each browser maker. The owner's commands reach Postgres through the API with the service key.](diagrams/system-context.svg)

[Interactive page](diagrams/system-context.html) · [source](diagrams/system-context.json)

- `src/`: the app. `src/main.tsx` mounts it, `src/app/routes.tsx` lists its screens, and each part has its own folder. See [`app.md`](app.md).
- `src/sw.ts` and `scripts/offline-files.ts`: the copy of the app's files that opens with no connection. It keeps all of them or none, because a host may answer with the page in place of a file it doesn't have yet.
- `wrangler.jsonc`: how Cloudflare serves the app. Only files: no code of ours runs there.
- `supabase/functions/_shared/`: money, budget, rate and profit rules, shared by the app and the server. They import nothing from outside. `kpis.ts` computes every figure the app shows about the business, `decision/` says whether a product is worth testing (see [`decision.md`](decision.md)), `lessons.ts` what the person taught the app, and `ask/` answers questions with what the other two compute.
- `supabase/`: the database, its tests and the sign-in email. See [`database.md`](database.md).
- `supabase/functions/send-push/`: sends to each phone the notices that are waiting. It is off until the owner makes its keys: see [`owner-runbook.md`](owner-runbook.md#turn-on-the-notices-of-the-phone).
- `supabase/functions/ask/`: answers the messages that aren't one of the fixed questions. It is off until the owner turns it on: see [the assistant](#the-assistant).
- `supabase/functions/draft/`: writes the ads of a product, for who asks for it. It is on and off together with `ask`: see [the ads of a product](#the-ads-of-a-product).
- `supabase/functions/photo/`: says what product is in a photo, for who asks for it. It is on and off together with `ask`: see [what is in a photo](#what-is-in-a-photo).
- `supabase/functions/shopify/`: listens to a shop that tells each sale as it happens. It needs no key of ours: see [a shop](#a-shop).
- `supabase/functions/meta/`: asks Meta what each ad spent, with the key of each person. See [what Meta spends](#what-meta-spends).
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
- There are six servers of our own. `send-push` decides nothing: the database says what to send and to whom. `ask` and `draft` read as the person who asks, never as the server, and write nothing but how many times they were used. `photo` doesn't even read. `shopify` checks who signs, and the database decides what the order is. `meta` asks and hands over the answer, and the database decides what enters the accounts. What needs more than a rule is a database function: `complete_onboarding`, `export_my_data`, `delete_my_account`, and the four that write in [the ledger](database.md#the-ledger).
- `ui/`, `i18n/`, `theme/` and `lib/` never import from a part of the app; the parts import from them.

## A shop

![The way of a sale. By hand, the app saves the order with save_order. With a file, the app sends the rows to import_orders, which brings each one with bring_sale. Told by the shop, the order comes signed to shopify, our server, which gives it to take_shop_order without anything of the customer; it is kept in shop_orders and goes to the accounts with bring_sale if all is known. If it isn't, the app asks the person which product it is or whether it is the same sale they wrote, and the answer goes to tell_product or tell_same, which brings it. When the person says that it arrived, set_order_state writes the sale in the ledger.](diagrams/sale.svg)

[Interactive page](diagrams/sale.html) · [source](diagrams/sale.json)

A sale reaches the accounts by hand, by a file, or told by the shop. `private.bring_sale` is the way in for the last two, so what comes twice is one sale: [`database.md`](database.md#the-ledger) has its rules.

The person makes two notices ("webhooks") by hand in their own Shopify, for an order that is made and for one that changes. So any shop can be connected with no app to install and no review to wait for, and the app has no way into the shop. The price is that only new sales come, and those from before are brought with the file.

`supabase/functions/_shared/shop/attend.ts` answers each notice. `shopify/index.ts` only starts it, so all of it runs in the tests. In this order, and each step can end it:

1. **Only what is sent to an address that exists,** and up to 1 MB, whatever it says of its own size. An address with no key yet answers the same as one that isn't there.
2. **The signature,** on the bytes as they came, compared in constant time. Nothing is read before it. A wrong one is told to the person, because it is usually a key that was copied badly.
3. **What the order says** (`order.ts`): its number, day, products, units, total, currency and state. It is read field by field, so the name, the phone and the address of the customer stay there: they aren't kept, passed on or logged.
4. **The database decides,** in less than two seconds. If it doesn't answer, the shop is told to try again, which it does for four hours. An order that the database can't take is answered as done, because insisting wouldn't change it and Shopify removes a notice that fails too often. Its number is then missing, and the app says so.

The log says how each one ended, `taken`, `test`, `refused`, `ignored` or `failed`, and nothing else.

- **"Paid" isn't "arrived".** With cash on delivery an order is pending all the way. Only what the carrier says counts, and it almost never says it to Shopify, so the person or the file of the supplier does.
- **One that is cancelled after it left came back.** With cash on delivery there is no money to return, so that is how a parcel that nobody received ends. It counts in the returns, and what it cost to come back is asked. Before leaving, it is only cancelled.
- **An order with two products is two orders here,** because the app follows each product: what sells, its test and its costs. So a parcel with two counts as two in "Orders", and the ads per order look a little lower than they are.
- **What the shop can't say, the person does:** which product it is when it has another name, whether it is a sale they had written, and what became of one that never came. Until then it is in no figure, and the app says so.
- **Without premium** a notice is answered and thrown away. If it weren't answered, Shopify would remove it, and coming back would be starting over.

## What Meta spends

With no key, the person copies what Meta says or brings its file. With Premium they can paste a key of their own Meta, and from then on it comes in by itself.

`supabase/functions/_shared/meta/attend.ts` does the work. `meta/index.ts` only starts it, so all of it runs in the tests. Two may ask: a person, with their session, and the schedule of the database, with a secret, for whoever hasn't been read for three hours.

1. **The key is checked before it is kept.** `graph.ts` asks Meta what it can do. One that could spend, publish or read messages is refused, and never stored: `ads_read` is all it needs. Then it goes to the vault, and nothing gives it back.
2. **Only questions are sent**, always `GET`, and to one address. The key goes in a header, except when Meta is asked about the key itself: that question only takes it in the address.
3. **A reading is whole or it isn't.** The last 28 days of each ad come in pages. If one is missing, late or strange, nothing is saved, and the last good numbers stay with their date.
4. **The database decides** what each day is in the accounts: [`database.md`](database.md#meta) has the rules.

The log has one word for each: `accounts`, `read`, `no:` with the reason, or `failed`.

- **A key and not a "Connect" button**, because the button needs Meta to review the app and the company behind it. The person makes the key in their own Meta, and can delete it there.
- **The app can't spend, by construction.** It doesn't promise not to: the key it accepts isn't able to.
- **What Meta calls each ad is all that joins both sides.** The name the app gives to an ad says of which product it is. Any other is asked, once.

## The assistant

`supabase/functions/_shared/assistant/` answers a message that isn't one of the fixed questions. `ask/index.ts` only starts it, so all of it runs in the tests. A message goes through seven layers, and each one can end it:

![A message to the assistant. The app sends it to ask, our server, with the session of the person. The server asks Postgres, through take_message, whether they may write now; if not, it says why. Then it asks Jev whether the message is about their business and honest, and gets four probabilities, while it reads the rows of the person under their own rules. If the message passes, it gives Claude the message and tools that only read. Claude says which figure it needs, or the words. The server checks every number in them, writes how it ended with close_message, and sends the app the checked words and the figures.](diagrams/assistant.svg)

[Interactive page](diagrams/assistant.html) · [source](diagrams/assistant.json)

1. **Who asks** (`attend.ts`): only from the address of the app, with a session that the sign-in service accepts, and only what the app sends (`handle.ts`). An email or a cell phone in the message is hidden before going on.
2. **How much** (`take_message()`): off, the money of the month, or the messages of the person. See [`database.md`](database.md#the-assistant).
3. **What about** (`jev.ts`): four questions to Jev, by TypeSafe: is it about their business, does it try to get past the rules, does it ask for something dishonest, or for someone else's data. If Jev doesn't answer, neither does the assistant.
4. **With what** (`read.ts`): the rows of the person, read with their own session, so the database applies the same rules as in the app. The figures come from `_shared/known.ts`, which the screens use too.
5. **What it can do** (`tools.ts`): look up a figure, try other numbers, read the lessons, and propose an entry, a sale or a page. **There is no tool that saves, spends, publishes, deletes or sends.** The amount of an entry or of a sale, and how many units were sold, have to be what the person said: if something is missing, it asks. The total of several units is worked out by the app. One card fits in an answer. To try other numbers, one that the app worked out is fine too.
6. **What it may say** (`check.ts`): every number in its words, in digits or not, has to be one it was given. So do the dates. With one that wasn't, or a link, a promise or a piece of its rules, the words are left out and only the figures of the app are shown. **It checks the number and not what it is said of:** "you kept 30.000" passes if 30.000 is what the ads cost. That is why the figures of the app always go under the words.
7. **How it ends** (`close_message()`): the message is given back if it wasn't answered. What is written down is how it ended and what it cost, never what was said.

`loop.ts` puts layers 3 to 6 together, with four requests to Claude at most and twenty seconds for everything. `meter.ts` refuses a request that could go over what was set aside for the message.

- **Names, lessons, earlier turns and what comes from a file are data.** They travel marked as such, `instructions.ts` never has any of them, and nothing they say adds a tool or a number.
- No provider gets the name, the email or an identifier of the person. A product is `p1`, `p2`…
- Nothing of the talk is stored. The browser sends the last six turns with each message.
- To change what it says or does: the tests of the folder first, and then `pnpm assistant:check --spend`, which is the only check that asks the real models.

## The ads of a product

![The ads of a product. The person answers a few questions in the app. The rules of _shared/campaign turn the answers and the price into three ads, their warnings and when to stop. Only if the person asks, the app sends the campaign and how it should sound to draft, our server, which counts it with take_draft in Postgres and gives back drafts that were checked. The app says what to type in Meta, the person publishes there and pays, and the app saves the test with its three ads. Later the person reads in Meta what each ad spent and tells the app that and which ad each order came from, and the rules say which one is the best and which ones to turn off.](diagrams/campaign.svg)

[Interactive page](diagrams/campaign.html) · [source](diagrams/campaign.json)

Everything but the drafts works with no server of ours and no model. **The app changes nothing in Meta**: what is published, paid or turned off there, the person does. With Premium it can read [what was spent](#what-meta-spends).

`_shared/campaign/draft.ts` writes another version of the three ads. It goes through the same door as a message (`attend.ts`), and then:

1. **What it may tell**: the answers of the person, the note they write, the name of the product and its price, read with their own session. What the app knows of the business doesn't go. An email or a cell phone is hidden first.
2. **What about** (`judgeTopic`): the same four questions as a message. Copies, prohibited goods or orders to the assistant end here.
3. **Writing**: one request to Claude, with its rules apart from the data and a fixed shape for the answer. An answer that was cut or refused isn't used.
4. **What it may say**: every ad is looked at by itself. One that doesn't fit, that has a number nobody gave, a link, or a phrase of `review.ts`, is left out. A phrase in the name of the product passes.
5. **What nobody told** (`judgeAdded`): "it resists water" has no number to compare, so Jev compares each ad with the facts. In doubt it is left out.

The person gets the ones that are left, and theirs stay in the place of the others. If none is, it doesn't count for them. **Nothing is used until they say so**, and what they don't use is only on their device. To change what it writes: the tests of the folder first, and then `pnpm assistant:check --drafts --spend`.

## What is in a photo

The camera works with no server: the person takes the photo and writes what the product is. With the assistant on, they can ask what it is. Nothing leaves the device until they press the button that says so.

`_shared/photo/identify.ts` goes through the same door as a message (`attend.ts`), and then:

1. **What is accepted**: a JPEG of at most 120,000 letters, the small copy that the app makes, without the place where it was taken. Anything else is refused before it costs.
2. **Looking**: one request to Claude, with the photo, fixed rules and a fixed shape for the answer. No name, email, product or figure of the person goes with it.
3. **What it may say**: a name here, one in English, a kind of the app or none, and whether a brand can be seen. A name with an address, a phone, a tag or a second line isn't shown: whoever made the box may have written on it for us. A photo where nothing is clear doesn't count.

What comes fills the form, and the person reads it before saving. The photo isn't kept or written down by the server. To change what it says: the tests of the folder first, and then `pnpm assistant:check --photos <folder> --spend`, with photos of your own.

## Regenerating the diagrams

[archify](https://github.com/tt-a1i/archify) turns each JSON file in `docs/diagrams/` into its page. Edit only the JSON. Keep the tool outside this repository, set `ARCHIFY` to its `bin/archify.mjs`, and run, from the root:

1. `node "$ARCHIFY" validate <type> docs/diagrams/<name>.json --quality showcase --json`, until there are no errors or warnings. `system-context` is an `architecture`; `sign-in`, `money`, `assistant`, `campaign` and `sale` are a `sequence`.
2. `node "$ARCHIFY" deliver <type> docs/diagrams/<name>.json docs/diagrams/<name>.html --quality showcase --json`. Delete the `<name>.delivery.json` it leaves: it has the paths of your computer.
3. Open the page, choose **Export**, then **SVG**, and save it over `docs/diagrams/<name>.svg`.
