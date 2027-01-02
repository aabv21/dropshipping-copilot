# The app

## Languages

Every text is in `src/i18n/en.ts` and `src/i18n/es.ts`, with the same keys. TypeScript refuses an unknown key, and a test compares the blanks (`{n}`). The app opens in the first language of the device it supports, or in Spanish. A person's choice is kept on the device.

## Themes and styles

`src/theme/tokens.css` holds the colors, each one written once for light and dark with `light-dark()`. With no choice made, CSS alone follows the device. A choice sets `data-theme` on the page.

Each person also picks the color of the app: blue, orange, teal, violet or pink. It sets `data-palette`, and is kept like the theme: on the device, and in the account for the next one. A palette is one color in five strengths, and `tokens.test.ts` measures the contrast of all of them, in light and dark. To add one, write it in `tokens.css`, in `PALETTE` (`theme.ts`), in both languages, and in the check of `profiles.palette`.

What a color means doesn't change with the palette:

- the strong one is the figure a card is about, and what the person keeps;
- a limit is in the color of the text;
- what was lost is gray, with stripes. Nothing else has stripes;
- green and red are for changes and verdicts, always with a sign or an icon.

Titles are wide and figures narrow and tall. Both are the same font, Archivo, which has a width axis. The ruler (`src/ui/Ruler.tsx`) shows where the money went, with marks of a round amount below it (`stepOf`).

Home asks one question in each card and answers it in a sentence, with the same components as Numbers. A card with nothing to say isn't there, and the ones beside it take its place (`.pairs`).

There is one menu, below on a phone and on top on a computer. It says how many orders wait for an answer.

Styles are plain CSS, in `src/theme/app.css`. The layout depends on the width of the app in `rem`, not on the screen: someone who doubles the text size on a computer gets the phone layout instead of a broken one.

## Signing in and the first steps

`src/auth/` asks for an email, then for the 6-digit code. Google shows only if the sign-in service says it is on, and the bot check only if its key is set. The tab remembers that a code is on its way, because a phone may reload the app while the person reads their email.

After that, `src/app/App.tsx` reads the profile and decides: the first steps if they were never finished, or the app. For that it waits for a fresh answer from the server, because the saved copy can be older than the last change.

- The first steps save at each "Next". The step someone was on is kept on the device, so a reload doesn't start over.
- **A form keeps only what the person changed.** Everything else follows the latest data, so a late answer fills in what they left alone and never touches what they wrote. The box of the budget that is open waits too: a suggestion that landed there would mix with what is being typed.
- The profile and budget forms are the same in the first steps and in More.
- `/more/plan` says what each plan has. Premium is announced as coming soon to whoever doesn't have it, there and wherever it is offered: it can't be bought, and nobody is charged. The owner can still [give it](owner-runbook.md#give-premium). Its button keeps `profiles.premium_interest_at`, for the owner to write to that person.
- `/privacy` says what is kept, who sees it and what can be done. It opens without signing in, so it can be read before giving an email; `Door` in `App.tsx` decides that. **Change its text when what is kept, or where it goes, changes.** `VITE_CONTACT_EMAIL` adds whom to write to.
- `/terms` says what the app is and isn't, and what isn't allowed. It opens without signing in too, and the sign-in links to it. **Change it when the app starts or stops doing something, or charging for it.**
- In More, each panel has its own address (`/more?open=budget`), so the back button closes it and a link can open it.

**Language and appearance belong to the device**, and work with no connection. The account keeps a copy of the last device used. A device where nobody has chosen takes the account's, and never sends its own defaults. The sign-in email keeps the language of the first sign-in.

## Money

Money has three parts: entries (`/ledger`), orders (`/ledger/orders`) and numbers (`/ledger/numbers`). The month and the open panel are in the address: `/ledger?month=2026-11`; with no month, the current one. The database rules behind them are in [`database.md`](database.md#the-ledger).

### Entries

- `readAll()` reads a list 1,000 rows at a time and checks the count: a total made from part of them would be wrong without looking wrong. Entries and orders are read with it.
- `linesOf()` turns rows into what a person sees: an entry, what it said before, and whether it was cancelled. The rows that cancel others are never shown on their own, but they do count in the totals.
- `<EntryForm>` records and corrects. Each form makes one id when it opens, so saving again after a lost answer can't leave two entries. If the first try was saved with something else, it says so. After that first try, a correction is always sent, even one that seems to change nothing.
- An amount like "1.5" is asked again, because it could be 1,500 or 1,500,000.
- In dollars, the form shows the pesos and the rate before saving. With no official rate for that day it asks for one.
- The rest of the form waits for the kind: one chosen beforehand would misfile a cost in silence. A sale has a form of its own, because it is an order.
- A product is added from the same form. Its name is unique, ignoring case, so writing it twice gives the same product.

### Orders

- The ones on their way for more than 5 days come first, with one tap to say whether they arrived or came back. The tap can be undone.
- An order writes its own sale and refund in the ledger, so those entries lead to the order instead of having a "Correct" button.
- A sale recorded as already delivered asks for the day it was ordered. Taking today for granted would make up the days it took.
- When an order comes back, the panel asks what the return cost, unless it is already recorded.
- Each order waits only for its own answer, so several can be marked in a row. A failure is told at once. When it was done, the message waits up to 3 seconds for the lists, so an order is rarely in two states on screen.
- A cost of an order can't be a refund: the order writes that one when it comes back. For part of the price given back, change what the customer pays.

### Numbers

Home and Numbers show the same figures, from the same `kpis()`, and nothing is added up anywhere else.

- **A figure without enough behind it isn't shown.** Its place says what is missing. A zero or a percentage from three orders would be taken for an answer.
- **An order that arrived with no cost of its product written** is counted in `uncosted`, and Home, Numbers and the answers of the app say beside what was kept that the real result is lower. Nothing is supposed there, as it is in [a test](#testing-a-product). One payment for several orders says nothing of which ones, so with one in those months nothing is said.
- The most that ads can cost per order is what a finished order leaves before ads. It counts sales only, and leaves out the costs of orders still on their way. It needs 20 finished orders, and at most half as many still open: a cost that names no order may be of one of those.
- A month under way is compared with the same days of the one before. Against the whole month, every month would start by looking bad.
- `aroundMonth()` is what both read for a month: three months, the same days all month long. The copy on the device is then still the one asked for the day after, with no connection.
- In the weeks chart, profit and loss share one scale. Every bar is a link to its entries (`/ledger?week=2026-12-14`), with the product and the campaign that were chosen, and the same data is in a table below.
- With one product chosen, its figures leave out the costs that belong to no product, and the screen says how much that is. The list of all of them shows those apart, so it adds up to the total.
- **With one campaign chosen** (`?campaign=`, the id of its test), only what is of that test counts: `ofTest()`, the same rule that says how a test went. An order is of the test it was placed in, and so is all it costs, whenever it is paid; a cost or some time with no order counts on the days of the test. Choosing it also chooses its days, up to 30 after it stopped, because in another period most of it would be missing. The days can be changed afterwards. An id that isn't of that product is ignored.

### Time

The panel is `open=time` on Numbers, over whatever period is being seen.

- The timer is only the moment it started, kept on the device. It goes on with the app closed, starts with no connection, and signing out deletes it.
- Stopping it fixes its time before saving. If it can't be saved, waiting for the connection doesn't add minutes.
- It starts with the identifier its record will have, so saving again after a lost answer can't record it twice.
- One record holds at most 24 hours. A timer past that was forgotten, so it can only be discarded.
- Time isn't money: a wrong record is deleted, with no history.

### Reports

The panel is `open=report` on Numbers. The file is made on the device, from the same rows and the same `kpis()` as the screen.

- `report.ts` decides what each sheet has. `csv.ts` and `xlsx.ts` only write cells, and each cell says what it holds, so a number stays a number and a day stays a day.
- The file waits for the latest data: unlike the screen, it can't correct itself a moment later. If the first try fails, it is made with what there is, and the panel says from when that is.
- Entries are the ones that count, as they are now. What was cancelled or corrected adds up to nothing, so it isn't there; the download of all the data, in More, has the whole history.
- **No text can run.** In a `.csv`, a text that looks like a formula gets an apostrophe in front, also after a comma or a semicolon inside it: a program that splits by the other one would leave that part alone in a cell. In a `.xlsx`, it is marked as text.
- The `.csv` follows the language: semicolons and decimal commas in Spanish, or Excel in Colombia would put everything in one column.
- The `.xlsx` is for Premium, and the app is what decides it: the file only has the person's own data, which they can always take for free.
- The `.xlsx` has its own writer, of about 150 lines. `exceljs` had no release in two years and brings nine dependencies, and the `xlsx` on npm is an old version. Nothing here needs what they add: formulas or charts.

### Orders and expenses from a file

`/ledger/import`, in three steps: the file, its columns, and what it will bring. Nothing is saved before the last one.

- **The file stays on the device.** `readFile.ts` reads it there, up to 5 MB and 2,000 rows. A column that looks like something of a customer starts left out, its data isn't shown, and only the columns the person chose are sent. The person can still choose it, because the guess may be wrong: "Nombre" can be the name of a product. An email or a cell phone in the note of an expense is hidden before saving it.
- `readCsv.ts` and `readXlsx.ts` are our own, for the reason that the writers are. What a file is comes from what it has, not from its name. An Excel file is opened only up to 50 MB, whatever size it says it has.
- `columns.ts` has the names that the reports of here give to each column and to each state. What isn't there is asked: once for each word, whatever the number of rows. A day like 03/12 is asked too, unless another row settles which number is the month.
- **Bringing the file again repeats nothing.** `ids.ts` makes the id of a row from the number of the order and its day. Without a number, from the day, the product, the units and the price, which don't change from one report to the next. Two rows alike in all of that are two orders. An expense uses its day, its amount, its product and its note.
- One that looks like another written by hand, with the same product, day and price, is asked about, and left out unless the person says that it is another.
- Several rows with the number of one order bring only the first: each one has the total of the whole order.
- When the file doesn't say which day an order arrived, it is the day of the order, and the screen says so.
- Only pesos: a column that says another currency isn't read. NOTE: a report in dollars would need the rate of each day; until then, those are written by hand.
- It saves in parts. If the connection drops, the screen says how many entered, and trying again finishes it.
- A person has 500 products at most. With more new ones than fit, it says so where they are chosen, before looking at anything.
- **What it shows before is what the database will do.** `useLook` sends the rows to `import_orders` with `p_look`, which brings them and takes them back. So the screen doesn't have a second version of those rules. It needs a connection.
- **The file of Shopify** (`shopify.ts`) is recognized by its columns, so none is asked. It has a row for each product of an order, and the total is only in the first: it is shared by what each product costs, and adds up to the peso. An order in another currency is counted apart and left out. Shopify almost never knows what arrived, and the screen says so. `?how=shop` opens the way to get the file.
- **The number of the shop** is what the file of Shopify, its notices and the file of a supplier have in common. With that column, the file of the supplier says how the sales that were already there ended, and what each parcel cost to send. [`database.md`](database.md#the-ledger) has the rules.
- **The number of an order** on screen is the one of the shop, or the one of the supplier if it has no other (`numberOf`). The panel that asks which ad each order came from shows it too.
- **The ads of Meta** (`?what=ads`, `ads.ts`) are one row for each ad and day. An ad is known by the name that the guide gave it, whatever its capitals; one that isn't is brought only if the person says whose it is.
  - A day goes to the accounts of its product only if nothing says it is there already: spending of that product, the days that the test has as complete, or as much spending with no product. Leaving a day out can be put right, and money written twice is hard to see. Today isn't brought, because it isn't over.
  - The totals of each ad are changed only by a file that has the whole test. If it begins later, the person says whether anything was spent before. Numbers from a later day stay.

### A shop that tells its sales

`/more/shop`, with Premium: the person makes two notices in their own Shopify, and from then on each sale comes in by itself. [`architecture.md`](architecture.md#a-shop) says why it is this way and what the server does with each one. Without Premium the same page offers the file first, and makes no address.

- **Three steps, each with its address** (`/more/shop/connect/1` to `3`), because most of it happens in another tab and people come back. The database says how far it can go: with no key there is nothing to test. That the notices were made is only known in Shopify, so the way to the second step is remembered on the device.
- **The key is typed and forgotten.** It goes to the database, which never gives it back. The field isn't one for a password, because the browser would offer to save it, and seeing it is how one knows that it is whole. A test looks for it in everything that stays on the device.
- **The last step changes by itself.** `useShop(true)` asks every three seconds while the page is open and something is missing, and each arrival is said once to who can't see it. A real sale is as good as a test.
- A notice that came with another key is told apart from none at all, so the person only looks at what is wrong. Saving another key starts the test again.
- **What the shop can't say is asked** (`Waiting.tsx`), at the top of `/ledger/orders`: which product is each one it calls by another name, once for each product whatever the number of sales, and whether a sale is one written by hand, which may have been the next morning or with a price without the shipping. Nothing is chosen beforehand, because a sale on the wrong product spoils its test. What waits is in no figure. `?is=` and `?same=` open each question.
- **That it goes well is said only with a reason** (`ShopState.tsx`). The row of numbers shows that none is missing, from the second order on. After seven days with no notice it says how long it has been, because Shopify can delete the notices without telling anyone; there is a notice of that too (`stopOf` in `useShop.ts`). When what comes is signed with another key, `/ledger/orders` says it as well, because nothing enters until it is changed. A hole is missing, not a sale, or may be about to come, and each one is said with words too.
- An order says its number, and one with several products says the whole and its parts (`OtherParts.tsx`). What is marked in one is marked in its parcel, which the screen says before and after. What it cost to come back is asked once for each parcel.
- Closing it stops the new sales, deletes the key and keeps what is in the accounts. The app has no way to delete the notices in Shopify, so it says that the person has to.

### What is spent on Meta

`/more/meta`, with Premium: the person pastes a key of their own Meta, and what each ad spends comes in by itself. [`architecture.md`](architecture.md#what-meta-spends) says how. Without Premium the same page offers the file of Meta.

- **Three steps, each with its address** (`/more/meta/connect/1` to `3`): making the key, pasting it, and choosing the account. `parts.tsx` says before anything what the key can do and what it can't. What is wrong with a key is said beside it, and the key is never in an address, in the copy on the device or in an error; a test looks for it.
- **An ad that waits** is asked about first (`PlaceForm.tsx`): a product, all of them, or not this business. Several can be answered at once. Until then its money is in no figure, and the page says how much it is, also of today. It is asked however long ago it spent, because the days of a test aren't complete without it. Any answer can be changed.
- **When Meta and the person don't agree** (`Apart.tsx`), over 5 % in a day, both amounts are shown and the person says which one stays, or that they are different things. Until then theirs stays in the accounts, a test counts what Meta says, and there is a notice.
- **Today isn't in the accounts yet**, because the day isn't over. `usePending()` gives what is missing, and `pendingEntries()` makes entries of it for what looks at a limit: the test, the budget and the assistant. The ledger, Numbers and the reports only have what is written. The page of a test says how much of its total is still only in Meta. So is what Meta says of more on a day that waits for an answer.
- **Nobody is asked for what Meta says.** `useByMeta()` is who tells the spending of a product. With it, the page of the test says when it was read in place of asking, and the ads say so in place of asking for their numbers. If the key stops or nothing is read for two days, both ask again. Yesterday isn't asked for either while Meta hasn't closed it, some hours after midnight: `meta_pending()` has it with 0.

## Checking a product

`/radar/:id` is one product, from its name to the answer. No page is read by the app: the person looks, and says what they saw.

- `links.ts` builds each search, with the name of the product in the language of that country. No link tells the other page where the person came from.
- `steps.ts` says which of the five steps are done. A step whose pages were seen too long ago counts as undone, and says so.
- One step is open at a time: the one asked for, or the first undone that wasn't skipped. When it is saved, the focus goes to the next one, or to the answer.
- Each step can be saved alone, and all of them can be repeated without leaving a second row.
- `useJudge()` gives the verdict with today's date. The rules are in [`decision.md`](decision.md).
- **The numbers** are the panel `open=numbers`. Its answer changes while the person types, with the same rules. What the last product cost to send comes already filled in, and says so; the fee follows the price. How much is explained there is what `experience` changes: every amount with an example for who is starting, only returns and fees for who has some sales, and none for who sells every week.
- Two amounts of money are said for ads: per delivered sale, and per order placed. The second is lower, and it is the one an ads page calls cost per purchase.
- From 20 finished orders in this month and the two before, `useOwnFigures()` replaces what was supposed: how many arrive, and what ads cost per order.
- **The message** for a supplier is copied, or opened in WhatsApp, by the person. The app sends nothing.
- A doubt about a permit stops the answer until the person settles it, and they can take that back.
- The score is hidden while data is missing: a low number would be taken for a bad product.

## Preparing the ads

`/radar/:id/ads` prepares the ads of a product before its test, in steps. `?step=` opens one of them, and `/radar/:id/ads/:number` one of the three ads. The rules are in `_shared/campaign/`. No model takes part, unless the person asks the assistant to write them.

- **What was said decides how far it goes**, so there is no step to keep: without the answers it is the first one, whatever the address says.
- **The three ads** come from the answers and the price (`write.ts`), each one starting from something different. They only say what the person wrote; what comes in the box, typed as a list, gets a "Trae" before it. While nobody changes them they follow the answers; one that the person or the assistant wrote stays as it is, and the screen shows what the app would write now.
- **Leaving is what saves** (`useLeaving.ts`): going on, going back or opening another part. If it can't be saved, the screen stays and says so, and the second time it lets go. An empty text is never saved.
- **The assistant can write another version** (`DraftSheet.tsx`, `Drafts.tsx`), if the owner turned it on. The sheet says what is sent, to whom, and how many times are left. What comes is shown apart from theirs, with a dotted border, until they use it, change it or refuse it. It is kept on the device (`useDrafts.ts`), because there are few a month: leaving the page or closing the app loses nothing. How it is checked is in [`architecture.md`](architecture.md#the-ads-of-a-product).
- "This isn't right" on one of those keeps what it said in `corrections`, and that one isn't used.
- **The warnings** (`review.ts`) are known words and phrases that Meta or the law may not allow. They warn and never stop anyone: the final decision about an ad is Meta's or TikTok's.
- **When to stop** uses the same figures that later look at the test (`stopTestAt`, `stopAdAt`), so what is said before is what happens after. Without the numbers of the product there is only the limit. A rule that asks for more than the limit isn't said: the limit comes first.
- **Publishing is by hand** (`guide.ts`, `PublishStep.tsx`): what is typed in Meta can be copied, and what is picked there is only said. The names of Meta's options are in the catalogs, under `camp.meta.*`, because Meta changes them. The budget is a total with an end date: Meta doesn't charge more than a total.
- **The guide for TikTok** (`?step=4&on=tiktok`) is for "Promote", in its phone app. Its page for ads asks for more than 20 dollars a day and, for WhatsApp, for a number connected to a paid service. Each video is promoted and paid for by itself, so `promotionsFrom()` shares the limit among them, and says to check before paying that together they don't go over it. TikTok doesn't say the minimum it asks for, or in which countries it offers each goal, so the screen doesn't either: it says what to do if it asks for more, or if the option isn't there. Its first message doesn't say which video it came from, so the person has to ask. What was spent there is written by hand.
- **"I published them"** saves the three ads as they are and starts the test with the id of the campaign. From then on they are what was published, whatever the answers or the price say later, and the next ads of that product start clean.
- The texts of the ads are always in Spanish, whatever the language of the app: they are for the customers.

### Which ad sells

`/radar/:id/results` compares the ads of a test (`AdsTab.tsx`) with what each one spent, which Meta or TikTok knows, and its orders, which the app knows. The rules are in `_shared/campaign/compare.ts`; Home, the page of the test and the assistant say the same, through `adviceOf()`.

- **The best one** has three orders or more, at a cost that pays off. **One to turn off** has spent at least what two orders may cost, and more than what its own orders pay for; never before a quarter of the limit, shared by the ads. The only one still on is judged by the rule of the whole test. **One that was turned off and pays off** with the orders written since goes on again, unless the test is at its limit or going badly.
- **Orders that don't say their ad** are asked about first, if they could change the answer. Every order asks which ad it came from while that product has ads out; not knowing is an answer. The first message of the customer has the number of the ad.
- **The app turns nothing off.** "I turned it off" writes the day, and can be undone. If none of those still on pays off, what has to stop is the test.
- **The numbers of Meta are totals** since the ads began (`CountSheet.tsx`), so a day that was missed doesn't matter. If they add up to more than the accounts have, the difference can be written as today's spending, and the days before count as complete. If those days have spending on ads with no product, it may be the same money: the app says so, and writing the difference is no longer the first button. If they add up to less, the app says so and changes nothing.
- Two days later the numbers say little of today, and the screen asks for new ones before deciding.
- **The next product starts from it** (`learned.ts`): the ad that was the best one in two or more finished tests of that category, and in more than any other, goes first, with those tests in sight. Its number doesn't change. It is worked out each time, so correcting an order corrects it. When a test is lost because of the ad, what the app offers to learn names the one that sold least.

## Testing a product

Once a product has a test, `/radar/:id` is that test and `/radar/:id/check` is the check. `?test=<id>` opens an older one.

- `useTested()` joins each test with the entries and orders of its product, and works out everything with `_shared/outcome.ts`. The rules are in [`decision.md`](decision.md). While something hasn't been read, nothing is said: half of it would be a wrong answer.
- **Starting** (`?open=start` on the check) takes the limit of the budget, and says how many days it lasts and what an order may cost in ads. With a limit that pays for fewer than 3 orders at that cost, it says what may not be known at the end, and never to raise it. If the app doesn't advise the test, it says why and asks to be sure. What it was saying that day is kept with the test.
- **While it runs**, what was spent is an ad entry like any other, so it is written once. The days that are missing are asked first, one by one (`SpendForm.tsx`), also after stopping if they could change the result. The app can't turn the ads off: `?open=stop` says where to do it, and waits for the person to say that it is done.
- **At the limit**, that is the only thing on the page. The limit can be raised, never below what is already spent.
- **After stopping** it waits for the orders. Stopping can be undone while it waits, and all of that day.
- **The result** says which costs nobody wrote down. A winner gets money of its own only if the person says so.
- "This isn't right" (`?open=wrong`) keeps what the person says, with what the app was saying.

## Notices

`/notices` is the list of what needs attention, and Home says how many are new. The database decides what to tell ([`database.md`](database.md#notices)); the screen adds the names and the figures of today, so an old notice never says something that has stopped being true.

- Each one leads to where it is solved. One that was already solved, or a limit that is no longer reached, says so.
- What Meta leaves for the person says what to do while it is so, and that it is over when it is.
- What was new on arriving stays in bold until the next visit.
- `?open=choose` is where each person turns a kind on or off.

With `VITE_PUSH_PUBLIC_KEY` set, and in a browser that can, it also offers to tell on that device. Without it nothing about phones appears.

- The browser asks for permission only after the person presses **Activar**. Saying no is kept on the device, and the choices still have the way back.
- An iPhone allows it only in the installed app, so there it says how to install it.
- A device belongs to one person. Signing out, or someone else coming in, turns it off there and takes away the ones on its screen; signing out of every device turns off all of them.
- The words are in `supabase/functions/_shared/push/words.ts`, not in the catalogs: the server writes them. `src/sw.ts` shows them and opens the screen where it is solved.

## The radar

`/radar` is the list of those products. `?list=tests` shows the tests, `?list=dismissed` the ones put aside, `?list=ideas` the [lists that were pasted](#ideas), and `?open=new` adds one.

- The best scores go first, then those with no answer yet, then the discarded ones. With the same score, the one closest to being tested.
- **For you now** marks as many products as tests fit in this month's budget. `useBudget()` does that sum for Home and for starting a test too: the budget, less what ads spent this month, with what only Meta has told of today, less what the running tests may still spend. What a winner spends with money of its own is apart. While any of it isn't known, nothing is said about it.
- **From five products on, the list can be filtered** by kind, by price and by how solid the data is (`filters.ts`). The filters are in the address (`?kind=`, `?price=`, `?data=`), so coming back from a product finds the same list. They only hide: "For you now" still marks the best of all of them, and the count on the tab is of all of them.
- A product with a test leaves the list: it isn't one more to go for. The tests have their own list, the most urgent first, and Home has the ones that aren't over.
- How often the app is right counts only the tests it advised, once 10 of them have won or lost.
- Putting one aside asks why, and the reason is kept with it. "I don't want to sell this kind" also adds the kind to what the person never sells, so the next ones like it are discarded from the start.
- With nothing checked yet, it asks for a name, says what the answers mean, and links to free pages with ideas (`IDEAS` in `links.ts`).

### Ideas

Those pages don't let a program read them, or ask for money or a permission for it. So the person reads them: they copy the list they see and paste it, and the app compares it with the last one they pasted from that page. `ideas.ts` does both, on the device.

- `namesIn()` keeps the names. It leaves out the places, the lines that are only a price, a rank, a rating or a time, a label that the page repeats five times or more, and what Amazon and Google Trends write around their lists. The same name is there once. Any other text of the page that looks like a name stays, and the person can delete it.
- The page isn't taken for granted: the person chooses it, because a list is only compared with those of its own page.
- `compareLists()` takes the last list of each page. A name is new when the list before it, of that same page, didn't have it. Otherwise it says since when it has been there without a break.
- **The first list of a page says nothing is new**: there is nothing to compare it with. One more than 7 days old says so, and asks for the one of now.
- Two names are the same when `simple()` makes them equal: capitals and accents don't count. With that it also finds the ones already in the radar, by their name here or abroad. The same thing said with other words counts as another.
- Pasting twice on one day corrects the list of that day. When what was written didn't begin from that list, the form says that it takes its place, also if another device saved it. 200 names fit in each, and the last 26 of each page are kept.
- A name from a page of the United States goes in the name abroad, and the form offers to translate it into Spanish.
- No score, figure or kind comes out of a list. Those come from [checking the product](#checking-a-product).

## Asking the app

`<Ask>` puts a button on every screen, and `?ask=1` in the address opens the panel, so the back button closes it. What it knows it answers by itself, with no outside service:

- `_shared/ask/facts.ts` has one fact for each question it knows (`QUESTION_KEYS`), computed by the same functions as the screens. `Answer.tsx` puts a fact in words, with where it comes from and the way there. **An answer never has a figure of its own.**
- `NEEDS`, in `useFacts.ts`, says what each answer comes from. If that was never read, it says so instead of answering. The answers in the panel are always today's.
- `_shared/ask/match.ts` finds the question that looks most like what was written. With no clear one it offers up to three, and never guesses.
  - One that names another time ("last month", "yesterday" for a figure of the month) is only offered: no answer is about it, except `sold`, which says today, yesterday, the last 7 days and this month.
  - A product can be named from any screen (`productNamed`), and then the question is about it. A figure of the whole business is never the answer to that: it is only offered.
- Inside a product, the questions are about it, and about its test while one is running. Only those with an answer are offered.
- What was asked lives in memory while the app is open. It is never stored, and it is sent only to the assistant.
- To add a question: its key and its fact in `facts.ts`, its words in `match.ts`, what it needs in `NEEDS`, its answer in `Answer.tsx`, and `talk.q.<key>` in both languages.

If the assistant is on (`useAssistantStatus()`), the panel says who reads what is written, and sends it what the app can't answer. What happens to a message is in [`architecture.md`](architecture.md#the-assistant); this is what the panel does:

- **The app goes first.** A tapped question, or a written one that surely is one of its own, never leaves the device or costs a message. Under the second there is a button to ask the assistant after all. With a number in it, it always goes to the assistant: it is something to work out or to write down.
- The words are the assistant's and the figures are the app's: each fact it used is drawn by `Answer.tsx`, and a line says which is which. With words that weren't fit to show, only the figures are there.
- **What it prepares isn't saved** (`DraftCard.tsx`). It is an entry when the person presses **Guardar**, or saves it from the usual form. The entry takes the id of the message, so pressing twice, or again after a lost answer, leaves one.
- One message at a time, and it can be stopped: the words go back to the box. An answer that arrives with the panel closed is there when it opens.
- When it can't answer, the panel says why, and offers the questions that cost nothing. "It didn't use a message" is said only when the server said so; if its answer never came, nobody knows.

The voice belongs to the browser (`useDictation.ts`). What it hears is written in the box, and only the person sends it. The first time, the app says that the browser may turn the voice into text on the servers of its maker. Where the app can't listen, like one installed on an iPhone, a phone says to use the microphone of its keyboard. Reading aloud (`useReadAloud.ts`) uses the voice of the device, and is off until the person turns it on in More. An answer of the assistant also has a button to hear only that one.

## The camera

`/camera` starts a check from a photo. The person says what the product is: nothing recognizes it, and nothing leaves the device until the product is saved.

- A phone (`pointer: coarse`) opens its own camera app, through a file input with `capture`. A computer uses `getUserMedia`, asked for only when the button is pressed, and `Live` turns the camera off as soon as it isn't on the page.
- Both can choose an image instead. On a computer it can be dropped: the file input covers the whole area.
- `shrink()` draws the photo again at 480 pixels at most. That makes it small, and leaves behind what the camera wrote inside the file, like the place.
- With 200 photos no more fit. The product is saved anyway, and the page says so and leads to it. A photo can be put or taken away later, where its details are changed: a product that was typed can have one too.
- The photo of a product is read only on its page, and stays 5 minutes in memory: everything in memory is written to the device each time something changes.

## With no connection

Two separate copies live on the device:

| Copy | Where | What |
|---|---|---|
| The app's files | the service worker, `src/sw.ts` | everything the build produced, saved on the first visit |
| The person's last data | IndexedDB, `src/lib/offlineCache.ts` | the answers already read, one entry per person |

- The app opens at once with the last data. With no connection, or after 4 seconds without an answer, it says when that data was read.
- Who is signed in comes from the saved session, without asking the server. That only chooses which copy to open; the database decides what each person may read.
- `clearCache()` empties the device and the memory, and drops any save still waiting. Signing out and deleting the account call it, and neither waits more than 2 seconds for the server.
- Opening the app always reads again, even if the saved data looks recent.
- Every request gives up after 12 seconds, reads included; one to the assistant, after 30.
- Writing needs a connection. A form keeps what was typed and says it wasn't saved.

The service worker is written by hand because the usual plugin (`vite-plugin-pwa`) depends on a package that lost its proof of origin, and our dependency policy refuses it. The build writes the list of files and their version at the top of `dist/sw.js`. It only exists in the built app: try it with `pnpm build && pnpm preview`.

## Updates

A new version downloads in the background and waits. The person sees "There is a new version" and decides when to update, so nobody loses a form halfway.
