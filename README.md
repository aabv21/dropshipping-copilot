# Dropshipping Copilot

A web app, for phone and desktop, that helps someone who sells by dropshipping decide what to sell, test it with a loss limit, and know whether it really made money. The name is provisional.

**It works with no outside service connected.** The only thing it needs is its own database and sign-in. Automatic market data, AI and store connections are optional extras, switched off by default.

**It supports the work, it doesn't do it.** Selling, answering customers, shipping and publishing ads happen in the tools each person already uses.

## Status

The foundation is done. It isn't published yet. Someone with an invitation can:

- sign in with a code sent to their email, with no password;
- answer four short steps: their test budget, their channels, what they like to sell, and their experience;
- see how many product tests that budget allows, and change it at any time;
- record a sale and follow it until it arrives or comes back: it counts as income only when it is delivered, and what it cost is kept with it;
- record what they spend and what comes in, in pesos or dollars, by day and by product; correct or cancel it without losing what it said before; and see what each month really left;
- bring many orders or expenses at once, from the report of where they sell, their carrier or their ads, in Excel or `.csv`: the app says what it understood before saving anything, bringing the same file again repeats nothing, and what it has about their customers never leaves the device;
- open Home and read what was left of the month and where the rest went, against the same days of the month before; what needs an answer; how many tests the budget still allows; whether ads, deliveries and their time pay off; which days orders come in; and what each product leaves;
- see the business in figures, by period, by product and by campaign: each one says what it means, or what is missing to have it, and each week's bar opens the entries behind it;
- record the time they work, with a timer that goes on with the app closed or by hand, and see what each hour leaves;
- take their entries to a spreadsheet as `.csv`, or with Premium the full report as `.xlsx`: summary, entries, orders, products, and what each figure means;
- write the name of a product and find out in about ten minutes, for free, whether it is worth testing: the app opens the right search in Google Trends, Amazon, TikTok, Mercado Libre and Meta's ad library, remembers what the person saw and when, and answers with its reasons;
- with nothing in mind, open free pages that show what is moving, copy the list they see and paste it: the app says what is new since the last one and what they already have, and each name starts a check;
- start from a photo, taken with the phone or the computer, or from a screenshot of an ad; and, if the owner turns the assistant on, ask it which product is in it;
- see all their products by score, with the next step of each one and which to go for with this month's budget, less what the running tests hold, filter them by kind, price and how solid the data is, and put aside those they don't want, saying why;
- work out what a product would leave, the most to pay for it and to spend on ads per order, and send the supplier a message that is already written;
- prepare the ads of a product by answering a few questions: three texts, each one starting from something different, a video to record with the phone scene by scene, a warning about what Meta or the law may not allow, how much to spend and when to stop, worked out with the numbers of that product, and what to put in each part of Meta or TikTok, ready to copy: the app publishes nothing, the person does;
- let each sale of their Shopify store come in by itself, as it happens, with nothing to install and no way into the store; the name, the phone and the address of who bought it are thrown away without being kept;
- let what they spend on Meta come in by itself, ad by ad, with a key that can only read: today's spending counts for the limit of a test from the first hour, and what the person wrote by hand is never written over;
- see which of those ads sells: say which one each order came from, copy what Meta or TikTok says of each or bring the file of Meta, and be told which works best, which to turn off and why; the next product of that category starts from the one that worked best;
- test a product with a limit on what they can lose: write what was spent each day, see whether it goes well, be told when to turn the ads off, and learn how it went once the orders arrive or come back; and see all of them in one list, with how often the app was right;
- be told, inside the app, when a test gets close to its limit, when an order takes long and when a result is known, and choose which of those they want; and get them on the phone too, at most two a day, never at night, and with no names or amounts on a locked screen unless they ask;
- say where the app was wrong about a product, and what they think explains each result; and let the app learn from it, or from what keeps happening in their tests: as a reminder, or as a rule that moves the score of the next ones, always in sight and theirs to change or delete;
- ask the app from any screen, by text or voice, about their month, their tests, their budget or the product they are looking at: it answers with their own figures and says where each one comes from, with no AI and no connection needed; and have the answers read aloud;
- if the owner turns the assistant on, ask anything else about their business, or tell it about an expense or a sale: it answers with the figures the app worked out, and what it prepares is saved only when they say so; and have it write another version of the three ads, only with what they said of the product, to use, change or refuse;
- install the app on a phone or computer, and open it with no connection on the last data;
- use it in Spanish or English, light or dark, and in one of five colors;
- see what each plan has, and say they want Premium when it exists: it is announced as coming soon, and nobody is charged;
- read what happens with their data and the terms of use before giving an email, download everything they have saved, or delete their account.

The assistant is off by default: it needs two outside services, and each answer costs money. It was tested with made-up answers, and not yet with the real models.

## Quick start

Needs Node 24, pnpm 11 and Docker.

```bash
pnpm install
pnpm db:start   # the local database
pnpm env:local  # writes .env.local
pnpm dev        # http://127.0.0.1:5273
```

Sign in with `invited@example.com`, and read the code at `http://127.0.0.1:54624`.

## Documentation

- [`AGENTS.md`](AGENTS.md): how to work in this repository, for people and AI agents.
- [`docs/architecture.md`](docs/architecture.md): the parts and how they fit.
- [`docs/app.md`](docs/app.md): languages, themes, offline use and updates.
- [`docs/decision.md`](docs/decision.md): when a product is worth testing, and why.
- [`docs/database.md`](docs/database.md): tables, rules and who can do what.
- [`docs/owner-runbook.md`](docs/owner-runbook.md): publishing it for free, copies of the data, inviting people, giving premium, turning off a source.
- [`docs/local-stack.md`](docs/local-stack.md): the local database, its ports and its emails.
- [`docs/testing.md`](docs/testing.md): what is tested, and how to run it.
- [`CONTRIBUTING.md`](CONTRIBUTING.md): branches, CI and dependencies.

No license: the code is public to read, and all rights are reserved.
