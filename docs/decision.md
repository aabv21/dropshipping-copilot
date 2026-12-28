# Is this product worth testing?

The rules behind each answer, in `supabase/functions/_shared/decision/`. They are plain functions: the same facts always give the same answer, and no model takes part. What a person teaches the app is in `_shared/lessons.ts`, and changes only the score. They don't know who brought the facts, so a person typing what they see and an automatic search are the same to them.

| File | What it decides |
|---|---|
| `facts.ts` | what was seen, for how long it counts, and how solid it is |
| `score.ts` | how good the opportunity looks, from 0 to 100 |
| `money.ts` | what each order would leave, and what would have to change |
| `verdict.ts` | the answer, and which products to go for this month |

## The answer

The first row that applies wins. It goes from what can't be fixed to what can.

| Answer | When |
|---|---|
| Discard | it is of a kind the person never wants to sell, or each order loses money even at the highest price seen here |
| Missing data | what we know is weak, there is no local price, a question has no answer, or the score is under 65 with a page still to look at |
| Wait | the score is under 65 with every page looked at, or it may need a permit and that isn't resolved |
| Promising | only its cost is missing. It says the most to pay for it |
| Test | its cost is known, and the money works |
| Wait | the money doesn't work. It says the cost or the price that would fix it |

With no cost yet, the first row counts the product as free: if it loses money even so, no supplier can fix it. Not being sure about a permit counts as needing one. When nobody sells it here, the local price is the one the person sets.

## How solid it is

Only what was seen in the last 14 days counts, and only the last look at each page.

- **Strong:** the product is on two pages abroad, and there are two readings of the local market.
- **Medium:** two pages abroad, or the same one twice at least 7 days apart, and one reading here.
- **Weak:** anything less.

Not finding it abroad is no proof of demand. Finding out that nobody sells it here does count as a reading.

## The score

It compares products with each other. It is not a probability of selling.

| Part | Points |
|---|---|
| Demand abroad, 25 | searches rising or steady 7, falling 3; best seller on Amazon 11, only listed 5; advertised on TikTok 7 |
| Momentum, 20 | searches abroad rising 14, steady 7; searches here rising 6, steady 3 |
| Gap here, 25 | sellers: up to 10, 15 points; 30, 11; 100, 6; 300, 3. Ads: up to 3, 10 points; 10, 6; 30, 3 |
| Local fit, 20 | a short video explains it 6; it suits the climate and the homes 7; people would pay the lowest price seen 7 |
| Logistics, 10 | not big, heavy or fragile 7; no battery and no sizes 3 |
| Learned from the person | what [their rules](#what-it-learns) add or take, up to 15 either way. The total stays between 0 and 100 |

Not being sure is worth half. If the person saw that almost nobody searches for it here, and there are no ads, the gap gives at most half: an empty shelf may mean that nobody wants it.

These points are a starting guess, all in one place at the top of `score.ts`, to be corrected with what real tests teach.

## The money

Per order **sent**, because the ones that never arrive also cost. With `d` as the share that arrives:

```
before ads = d × (price − product − fees) − shipping − (1 − d) × return
```

If what comes back can't be sold again, the product is lost too: `− (1 − d) × product`.

The money works when what is left, after keeping 15% of each sale, covers what an order takes in ads: the person's own average, or 25% of the price until they have one. An average under 5% of a sale isn't believed: some ads are probably missing from the ledger, so the 25% stays. Fees are a share of the price, so they grow with it.

An example: at $ 119.900, with a product of $ 27.000, fees of $ 4.800, shipping of $ 14.600, returns of $ 9.000 and 7 of every 10 arriving, each order leaves $ 44.370 before ads. Keeping 15%, there are $ 31.780 for ads, and it takes about $ 29.975. It works. The most to pay for the product is $ 29.500. With no cost known, the price that would work is worked out for a product of $ 500, the cheapest there is.

## For this month

Among those to test or promising, the best scores, as many as tests fit in the budget (`budget.ts`). With one or two tests, only those with strong data; from three on, medium is enough.

## A test

`_shared/outcome.ts` says how a test is going and how it went. It adds up what the ledger and the orders say, each time.

**What belongs to it.** The orders placed on its days, with all they cost, whenever it was paid; and the costs of the product that name no order, on those same days. A day shared by two tests of a product is of the one that began last. A cancelled order isn't counted, but what it cost is.

**Costs nobody wrote down** come from the numbers of the product, order by order: the product of each one delivered, the shipping of each one that left, the return of each one that came back, and the fee of each sale. Otherwise every test would seem to win. One payment that names no order covers them all, if it is at least half of what the numbers of the product say; a smaller one is of only some of them, like a sample, and the rest is supposed. When it covers them but is more than a tenth less than those numbers, it was cheaper or one was forgotten, and the app can't know which. So nothing is added: the screen says how much is missing (`short`), the money it proposes for ads is what would be left with it (`leastKept`), and a test that would have lost with it isn't said to have won. The screen says which costs were supposed, and which nobody knows.

**Days with no ads written** are more often forgotten than days with no ads: the app can't see the ads. Each one counts as what the person planned per day wherever that could change the answer, until they write it or say that all of it is written (`ads_complete_to`). The notices of the limit count the same way ([`database.md`](database.md#notices)), and an integration test compares both.

**While it runs**, each order may cost in ads what the numbers of the product leave for them, after keeping 15%.

| It goes | When |
|---|---|
| well | at least 3 orders, at a cost they can pay |
| badly | they cost more, and what 3 orders may cost was spent, or a quarter of the limit if that is more |
| not known yet | days with no ads are missing. More ads can only make it worse, so "badly" is still said and "well" is not |
| too early to say | anything else |

**After stopping**, it waits until 9 of every 10 orders have arrived or come back, or 30 days. Before that, an order on its way could still come back.

| Result | When |
|---|---|
| won | money was kept, with at least 10 delivered, no cost is unknown, and it would still be kept with the ads of the days nobody wrote |
| lost | money was lost, after spending at least half the limit |
| not known | anything else |

**The money for tests.** A running test holds what it may still spend. What a winner spends in ads after its test isn't taken from there once it has money of its own.

## What it learns

`_shared/lessons.ts`. Nothing is learned until the person agrees, and the words come from templates, not from a model.

**When it asks**

- After "this isn't right". That it doesn't sell here takes points. That the answer is wrong takes them if it said to go ahead, and adds them if it said to wait because of the score. In any other case nobody can say whether the product is better or worse for it, so it can only be a reminder.
- After saying why a test was lost, unless they don't know why.
- When three different products of a category lost for the same reason, or won. Testing one product three times counts as one. With results both ways it doesn't ask.

**What it does**

| Kind | Effect |
|---|---|
| Rule | 10 points more or less for the products of its category, from a price up if the price was the reason. All the rules together move at most 15 |
| Reminder | shows with those products, and changes nothing |

**A rule that stops being true goes back to a reminder.** One result against it is enough: a win for one that takes points, a loss for one that adds them. For a rule the person wrote, only results known since that day count, because they already knew the earlier ones. This is worked out each time and never stored, so correcting an amount can bring the rule back.

**It is never used in silence.** A product with a rule says which one, how many points, and what the answer would be without it. Everything learned is listed in More, with where it comes from, to change, pause or delete.
