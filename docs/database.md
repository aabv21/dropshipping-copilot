# Database

Postgres, on Supabase. Everything is built from `supabase/migrations/`, in order.

## Tables

| Table | What it holds | A signed-in person can |
|---|---|---|
| `profiles` | one row per account: settings, tastes, monthly test budget | read their row; change the listed settings |
| `invitations` | emails allowed to create an account | nothing |
| `entitlements` | premium access: a grant by the owner, a purchase, or both | read their row |
| `exchange_rates` | the official dollar rate of each day | read all |
| `products` | what a person sells | read, add and rename theirs |
| `orders` | each sale, from the day it is placed until it arrives or comes back, and the ad it came from, if the person says | read theirs; change them with the functions below |
| `ledger_entries` | every amount in or out, written once | read theirs; add with the functions below |
| `time_entries` | minutes worked | read, add and delete theirs |
| `product_checks` | what a person says about a product before testing it: its kind, its name abroad, seven answers, and what an order would cost | read, add and change theirs |
| `observations` | what they saw on each public page, by day and country | read, add and change theirs |
| `idea_lists` | the names they copied from a public page with ideas, one list per page and day. The last 26 of each page | read, add, change and delete theirs |
| `product_photos` | one small photo of each product | read, add, change and delete theirs |
| `product_tests` | the products tested with ads: the limit, the days, and what the app answered when it began | read and add theirs; change the limit, the end, up to which day the ads are written, the reason and the winner's own money |
| `campaigns` | the ads being prepared for a product, or those of a test: what the person said about it, and how much to spend. One that began has the id of its test | read, add and change theirs |
| `ads` | the three ads of a campaign: what they say, who wrote them, what the app proposed then, and what each one spent | read, add and change theirs |
| `corrections` | where the person said the app was wrong about a product, or the assistant about an ad | read and add theirs |
| `lessons` | what the app learned from them, or what they said it shouldn't: rules that move the score and reminders that don't. 200 at most | read, add, change and delete theirs |
| `notices` | what they were told: a test near its limit, orders that take long, a result, a week, sales of the shop that aren't in the accounts, something of Meta. No amounts and no names | read theirs, and say that they saw them |
| `shops` | the shop that tells its sales: the address where it writes, and when each notice came. The key it signs with isn't here | read theirs; change it with the functions of [the shop](#the-shop) |
| `shop_products` | which product of theirs is each one of the shop | read theirs; `tell_product` says it |
| `shop_orders` | what the shop said last of each order, and what it waits for. Nothing about who bought it | read theirs; `tell_same` answers |
| `meta_links` | the ad account of Meta that is read: until when, and whether its key still works. The key isn't here | read theirs; change it with the functions of [Meta](#meta) |
| `meta_ads` | what each ad of Meta is here: of which product, of none in particular, or not of this business | read theirs; `place_meta_ads` says it |
| `meta_days` | what each ad spent on each day, with its chats and clicks | read theirs |
| `meta_written` | whose is what the ledger says of a product and a day: Meta's or the person's | read theirs; `tell_meta_days` answers |
| `assistant_days` | how many messages a person wrote to the assistant each day, and how many times it wrote ads for them (`kind`), how many were given back, and what they cost. Never what they said | read theirs |

Rules that aren't obvious from the columns:

- **Money is whole numbers in minor units** (pesos have no cents, dollars have two), next to its currency. Never a decimal.
- `profiles.premium_interest_at` is when the person asked to be told about Premium. It gives them nothing.
- `profiles.palette` is one of the five colors of the app, blue at first.
- `profiles.country` and `main_currency` accept one value each, Colombia and its peso. No screen asks for them.
- A niche can't be liked and refused at once, and the loss allowed per test can't pass the monthly budget.
- A rule of `lessons` is worth 10 points, more or less, and a reminder none. Whether a rule still holds isn't a column: [`decision.md`](decision.md#what-it-learns) says how it is worked out.
- `onboarding_completed_at` is set only by `complete_onboarding()`, which refuses with `budget_required` when there is no budget.

## Accounts

- **By invitation.** The sign-in service calls `hook_invited_only` before it creates an account and refuses unknown emails with `not_invited`. Triggers ask for the same when an account is created or changes its email, in case the hook is switched off. Removing an invitation doesn't close an account that already exists.
- **No passwords.** A trigger drops any password. Without it, someone who knew an invited email could sign up first with their own password, and get in with it once the invited person confirmed the account.
- `handle_new_user` creates the profile with the account. Deleting the account deletes everything of theirs.
- **Taking the data away.** `export_my_data()` returns every row that belongs to the person. It finds the tables by their `user_id` column, so a new table is included with nothing to add.
- **Deleting the account.** `delete_my_account()` erases the account, everything of theirs, and the invitation, because it holds their email. It asks for a sign-in less than ten minutes old and refuses with `reauth_required` otherwise, so a phone left unlocked isn't enough.

## The ledger

Nothing in it is changed or erased, not even by the server. Five functions write, and each one can be sent again with the same values: a retry after a lost answer leaves one row.

| Function | What it does |
|---|---|
| `save_order` | adds an order, or changes what it says. The ad has to be of a campaign of that product. With a state it is a new one: sent again after it changed, it is refused with `already_saved` and stays as it is |
| `set_order_state` | moves it, and the rest of its parcel: `placed`, `shipped`, `delivered`, `returned`, `cancelled`, in any direction |
| `add_entry` | records any other income or cost |
| `correct_entry` | cancels an entry and, if a new one is given, records it in its place |
| `import_orders` | adds up to 200 orders that come from a file, or moves ahead the ones it already had. With `p_look` it only says what it would do |

- **A correction adds two rows.** A reversal takes away what the entry added, on the same day, and points at it with `reverses`. The new entry points at it with `replaces`. So the period with the mistake is the one that gets fixed, and the history stays.
- **A total is a sum of `main_minor`.** That column is the amount in pesos, rounded once, when it was written. `amount_minor` and `currency` are what the person typed. Both are positive except in a reversal; the type says whether it is income or a cost.
- **An order writes its own income.** The person never records a sale by hand:

  | The order | In the ledger |
  |---|---|
  | placed, on its way or cancelled | nothing |
  | delivered | a `sale`, on the day it arrived |
  | returned after being delivered | that `sale`, and a `refund` on the day it came back |
  | returned without being delivered | nothing |

  Going back, or changing the price or the product, corrects those rows the same way. The costs of an order follow its product.
- **An order from a file never undoes what the person did.** The app gives the same order the same id each time. `import_orders` answers what it did with each one: `saved` if it is new, `moved` if the file has it further ahead, `kept` if it was already like that, and `stays` if the app says something else, which is left as it is. One that arrived can only come back, and nothing else goes back or changes its price or its product. Its shipping is written when it leaves, once. One order it refuses stops them all. It keeps the number of the supplier in `supplier_number`, only to be shown: two orders of one file may have the same product, price and day. `shop_number` is the other one, the one that says that two sales are the same.
- **The same sale told three times is one sale.** A shop, the file of a supplier and the person can each tell it, in any order. `private.bring_sale` is the only way in for what a file or a shop tells, and it knows an order by `shop_number`, the number the shop gave it, less than 30 days apart.
  - An order of the shop with two products is two rows with that number, and their amounts add up to what the customer pays. The supplier tells one parcel, so its row is about all of them, or about one if what it charges is closer to that one.
  - What a person says of one of them goes for the others that have been in the same place on the same days, because they are one parcel. `isSameParcel` in `src/orders/steps.ts` follows the same rule, to say it first. One that left or came back alone goes on alone.
  - The amounts are the ones of the shop. The supplier says how it went and what the shipping cost, never the price.
  - `told_minor` and `told_product` are what was last told. While the order still says that amount, a newer one takes its place; if it says another, the person corrected it, and it stays. One moved to another product is still the same sale.
  - `told_order` is the id that Shopify gives to the order, when the shop itself told it. A file knows less, for example not which product was given back, so it doesn't write over it. It also tells two shops of one person apart, because every new one begins at the same number. With files only the number is left, so there two shops of the same month can still be taken for one.
  - A parcel that came back or was cancelled is over. If the supplier sends another one for the same number, it is another sale.
  - What a person's files and shop bring goes one at a time, with a lock of that person, because two at once would each see that the order isn't there yet.
- **Links include the owner.** Every foreign key between these tables is `(user_id, …)`, so the database itself refuses a row that points at someone else's.
- **One unique index per rule.** The primary key is `(user_id, id)`, with no other over `id`. `on conflict` watches a single index, so with two, equal writes at the same instant could fail in the other one after being saved.

What the functions refuse, as the message of the error:

| Message | Why |
|---|---|
| `already_saved` | that id was already used for something else, or the order changed since it was sent: what is stored stays |
| `already_corrected` | the entry was corrected before; correct its replacement |
| `too_many` | more than 200 orders in one call |
| `too_many_products` | more than 500 products of one person |
| `too_many_photos` | more than 200 photos of one person |
| `moved_elsewhere` | the order is no longer where the person saw it (`p_from`): it was moved on another device |
| `belongs_to_order` | a sale or its refund: change the order instead |
| `no_rate` | an amount in dollars with no official rate for that day; send the person's own |
| `day_out_of_range` | before 2000, or later than tomorrow |
| `not_found` | it doesn't exist, or it isn't theirs |

## Product checks

- **The verdict isn't stored.** The app computes it from these two tables with [`decision/`](decision.md). A stored one would still say "test it" after the facts got old.
- **One look per page, country and day.** Looking again the same day fixes it. Another day adds a row, so the history stays.
- Each page answers one thing, and `observations_match_source` refuses anything else: Amazon gives a rank, Mercado Libre a number of offers and two prices.
- A null cost is one nobody has typed yet. It isn't a zero.
- A photo is the image itself, a JPEG of at most 120,000 characters as text, and never an address: opening one would tell its owner who is looking. It has its own table so that reading the products doesn't bring the photos along.

## Tests

- **How a test goes and how it went aren't stored.** The app computes them from the ledger and the orders with [`outcome.ts`](decision.md#a-test), so correcting an entry corrects the result.
- `verdict` and `snapshot` are what the app answered the day the test began, and what it was based on. They can't be worked out later, and no person can change them. They say how often the app is right.
- One test at a time per product, and two never begin on the same day: nobody could tell which one an order is of.
- The reason and the winner's own money exist only once it stopped. Starting it again takes them away.
- A correction is only added. What a person thought on that day stays.

## Notices

`read_notices()` first writes what there is to tell the person who asks, and then returns the last 60 days, at most 100. It works with nothing configured.

- The key of each notice says what it is about, so the same thing is told once.
- **A limit** is told at 80 % and at 100 %. A day of the test with nothing written counts as the amount planned per day: the app can't see the ads, and a day is forgotten more often than it has no ads. Those are marked `guessed`, and they don't stop the real one. What only Meta has told, `private.meta_pending()`, counts as written. `private.limits_reached()` counts it as `mayHaveSpent` in `_shared/outcome.ts`; `integration/notices.int.test.ts` compares both.
- **A limit that is no longer reached** is deleted, because it was raised or an amount was corrected. If it is reached again, it is told again.
- **A result** follows the same rule as `phase` in `_shared/outcome.ts`, compared in the same file.
- **The shop** (`private.make_shop_notice`) is told once a day at most, when a sale waits for an answer or never came, and only if there is something new since the last time: nobody is told twice about what they haven't answered. A phone gets it only while something is still pending. With `n` in 0 it says that nothing comes any more, by `private.shop_stopped()`: a week with no notice, or the last one signed with another key. That is told once for each time it stops, because a shop that was silenced leaves no hole in the numbers.
- **Meta** (`private.make_meta_notice`) has six kinds, because each one asks for something else. `private.meta_says()` says which are true now, and a phone gets one only while it still is:

| `kind` | It is so while |
|---|---|
| `meta_account` | Meta stopped the ad account, so the ads aren't out |
| `meta_key` | the key stopped working |
| `meta_ends` | the key ends in a week or less; `day` is that day |
| `meta_quiet` | nothing was read for two days, and it isn't the key |
| `meta_apart` | on `n` days Meta says more than the person wrote. Told again only when there is a newer one |
| `meta_ads` | `n` ads that spent something wait for an answer |

  Each is told once for each time it begins. Without premium, or before an account is chosen, there is nothing to tell.
- Which day it is depends on `profiles.timezone`. Without one, or with one the database doesn't know, it is Bogotá's.
- A kind the person turned off isn't written at all.

### On the phone

`push_devices` has the address and the keys each browser gave. `save_push()` is the only way in: it accepts only the addresses of the four browser makers, because the server writes to them, and it takes the device from whoever had it before.

Every fifteen minutes `private.send_pushes()` calls the `send-push` function, which asks `take_pushes()` for what to send. It does nothing without `push_url` and `push_secret` in the vault.

- Two a day at most for each person, in their own time zone, and none in the hours they chose. The limit of a test doesn't count for the two, but it does wait for the morning, and at most five go at a time.
- An answer has room for 1,000. What doesn't fit goes fifteen minutes later.
- What was already seen in the app, what is more than a day old, and what was already solved are not sent.
- What fails for one person is skipped with a warning in the log, and the rest get theirs.
- They are marked before they are sent, so one is never sent twice. One that gets lost stays in the list of the app.
- Names and amounts leave the database only with `profiles.notify_details`.

## The assistant

What it may cost is decided here, before anything that costs. The functions of the server are only for the service key.

- `take_message()` counts a message before it is answered: `ok`, or why not: `off`, `cap` (the money of the month: everyone's, or the part of this person), `month` or `today` (the messages of the person). It also sets aside the most a message can cost, 0.01 dollars, so many at once can't go over the limit together.
- `close_message()` says how it ended and puts the real cost in its place. Only an answer counts for the person: one that was refused, or that failed, is given back. All of them count for the 60 tries a day.
- `take_draft()` and `close_draft()` do the same for the ads it writes, with the same switch and the same money: 2 times a month, 20 with premium, 10 tries a day, and 0.05 dollars set aside for each. `take_photo()` and `close_photo()`, the same for what it says of a photo: 10 times a month, 100 with premium, 20 tries a day, and 0.005 dollars. One rule serves the three, in `private.assistant_take()` and `private.assistant_close()`, with the numbers in `private.assistant_limits()` and `private.assistant_reserve()`.
- **Nobody uses it all.** A person takes a fifth of the money of the month at most, or two with premium. What was set aside for a message is in `assistant_days.cost_micros` until it is closed, so many at once count too.
- A message that was cut halfway is never closed. It stays counted, as if it had cost all of it.
- The month and the day are Bogotá's, for everyone.
- `private.assistant_settings` is one row: whether it is on, the limit, and what the month has cost. The cost isn't a sum of the days, because those are erased with each account. Only `manage_assistant()` changes it, from the owner's command.
- `assistant_status()` is what the app asks to know whether to offer it.

## The shop

`open_shop()` gives the address, only with premium, and `save_shop_key()` keeps the key. It goes to the vault, and `private.shop_keys` says which one it is: no answer and no download has it. Closing the shop or deleting the account deletes it.

`take_shop_order()` is what the function calls for each notice. It keeps the last thing the shop said of the order, by the clock of Shopify, because they come repeated, late and in any order. Then `private.settle_shop_order()` puts it in the accounts or says what it waits for:

| `waits` | Until |
|---|---|
| `product` | the person says which product it is. One with the same name enters by itself |
| `same` | they say whether it is the one they wrote by hand: the same product and day, or up to two days apart with the same price. Of several, it is asked about the one that is most alike (`private.far_from`), whichever came first, and the others enter. If it is, it takes the price of the shop |
| `currency` | nothing: it isn't in pesos, and the app only adds those |

- The whole order waits, not only one of its products, because its total is shared among all of them. One that is in the accounts already and gets a product that nobody knows goes on with the rest, and only that product waits. What waits isn't in any figure, and the screen says so.
- Each order written by hand can be only one of the shop.
- A file that brings a waiting order answers for it, so `import_orders` looks at them again.
- **`shop_row()`** is the row of numbers of the shop, since it was connected. Shopify numbers its orders one after another, so a hole is a sale that never came. It is the only sign, because Shopify doesn't tell when it stops sending. It begins with the first order made while connected, and before that there is no row: what comes may be about an old one. Each number is `here`, also when a file brought it; `no_sale`, a test or what the person says with `not_sales()`; `missing`; or `soon`, for the four hours that Shopify insists after a later one came. It goes 500 numbers back.
- Connecting another shop with the same address starts the count again, because its numbers are others.
- 5,000 new orders a day at most for each person.

## Meta

The function `meta` asks Meta and hands over what it said, a reading at a time, to `take_meta()`. It keeps each day of each ad, and `private.settle_meta()` leaves the accounts saying the same. It runs after each reading and after each answer of the person, holding the row of `meta_links`, so two at once wait for each other. Reading the same twice changes nothing.

- **An ad is known by the name the app gave it**, `Moon lamp, anuncio 2`. Any other waits until the person says what it is, and until then its money is in no figure. They can change their answer, and its days move with it.
- **Only days that are over go to the ledger**, three hours after midnight in the time zone of the account. One entry for each product and day, with the note `Meta`. Meta corrects its numbers for 28 days, so an entry can be put right, once every 20 hours at most.
- **What the person wrote goes first.** `private.meta_book()` puts side by side, for each product and day, what Meta says and what they wrote by hand, and everything else reads from it. `meta_written.whose` says how each day was decided:

| `whose` | The ledger has |
|---|---|
| `meta` | what Meta says, or nothing if it says nothing |
| `person` | what they wrote before Meta's was here, or the same amount written after it, or nothing if they had said that the day was complete. If Meta says over 5% more, `meta_apart()` lists the day until they answer |
| `both` | both: theirs was of something else. They said it, or wrote much less than Meta when Meta's was already here |
| `kept` | what they wrote, for good. Also when they corrected an entry of Meta |

- **What they wrote with no product** may be of any product that has nothing of its own that day, so it is compared with all of those together: 50,000 with no product against a lamp of 40,000 and a roller of 45,000 is one question, of 50,000 against 85,000. Its row in `meta_apart()` has no product, and the answer is for all of them.
- **`meta_pending()`** is what is spent and isn't in the ledger: today, and what Meta says of more on a day that waits for an answer. The limit of a test and the budget count it, so a part written by hand never hides what was spent; the accounts of the month don't. What was written with no product may be that same money, so it is taken off once, in a row with no product and a negative amount. A day that Meta hasn't closed yet and says nothing of has a row with 0: until it is read again, after three in the morning, nobody is asked to write yesterday, and the limit doesn't guess it.
- **`product_tests.ads_complete_to`** moves by itself to the last day that is over, because Meta knows the days with no ads. It stops before the first day of the test on which an ad that waits spent something. `ads` gets what each one spent and its chats, or its clicks if it sells in a shop. One that isn't in Meta gets a zero only if every ad of Meta says which one it is, and what the person wrote of it stays: it may be out somewhere else.
- Dollars enter with the official rate of the day, as when they are written by hand. With no rate they wait.
- What Meta leaves out of a reading stays as it was: a missing row is never a zero.
- **The key** is in the vault, like the one of the shop, and `private.meta_keys` says which one it is. Only the server can save one, because it checks first that it can't spend.
- **When.** `private.read_meta()` runs every ten minutes and calls the function if somebody is due: three hours after the last time, ten people each time. It does nothing until the owner saves its address and its secret (`meta_url`, `meta_secret` in the vault). A person may ask for it every fifteen minutes.
- `meta_turn()`, `save_meta_key()`, `choose_meta()`, `meta_key()`, `take_meta()`, `stop_meta()` and `due_meta()` are only for the function. The rest are for the person.

## The dollar rate

Every six hours the database reads the official rate (TRM) from Colombia's open data, with no key: `private.sync_exchange_rates()`, scheduled with `pg_cron`. It stores the last ten published rows, one per day, so a few failed runs leave no gap. A failed run stores nothing and shows in `cron.job_run_details`.

An amount in dollars uses the rate of its own day, or the latest of the five days before it, and remembers which. With none, the app asks for one; the entry then says the rate is the person's own. A new database has no rates until the first run; to start one by hand, run `select private.sync_exchange_rates();` in the SQL editor.

## Adding a table

1. Write its tests, including what another person must not see.
2. Enable row-level security, `revoke all from anon, authenticated`, then grant only what is needed, plus `service_role`. A table with a `user_id` must let its owner read it, and must be erased with the account (`references auth.users on delete cascade`). `account.test.sql` fails otherwise.
3. Bound every text column, and index every foreign key.
4. Run `pnpm db:reset && pnpm db:test && pnpm db:lint && pnpm db:types`.
