import { adName } from '../../supabase/functions/_shared/campaign/guide.ts';
import type { AdRow } from '../campaigns/useCampaign.ts';
import type { EntryRow } from '../ledger/useEntries.ts';
import { amountOf, type Answers, type Columns, dayFrom, readerOf, type Wrong } from './rows.ts';
import { simple, type Table } from './table.ts';

/** What an ad spent on a day, as a row of the file of Meta says it. `contacts` is null if no column has them. */
export interface AdSpend { at: number; ad: string; day: string; amount: number; contacts: number | null }

export function toAds({ rows }: Table, columns: Columns, { order, today }: Pick<Answers, 'order' | 'today'>) {
  const read = readerOf(columns);
  const hasContacts = [...columns.values()].includes('contacts');
  const spending: AdSpend[] = [];
  const problems: Wrong[] = [];
  for (const row of rows) {
    const [ad, said] = [read(row, 'ad'), read(row, 'amount')];
    // The totals of the report have no ad: they are the other rows again.
    if (ad === '') continue;
    const [day, amount] = [dayFrom(read(row, 'day'), order), said === '' ? 0 : amountOf(said)];
    if (day === null) problems.push({ at: row.at, what: 'import.wrong.day' });
    else if (day > today) problems.push({ at: row.at, what: 'import.wrong.future' });
    else if (amount === null) problems.push({ at: row.at, what: 'import.wrong.expense' });
    else spending.push({ at: row.at, ad, day, amount, contacts: hasContacts ? amountOf(read(row, 'contacts')) ?? 0 : null });
  }
  return { spending, problems };
}

/** A test whose ads were published with the names of the app. */
export interface Begun { id: string; product: string; name: string; started_on: string; stopped_on: string | null; /** Up to when its spending is all written. */ complete_to: string | null; ads: Pick<AdRow, 'number' | 'spent_minor' | 'contacts' | 'counted_on'>[] }

interface Sum { spent: number; contacts: number | null }
const add = <Key>(sums: Map<Key, Sum>, key: Key, { amount, contacts }: AdSpend) => {
  const before = sums.get(key) ?? { spent: 0, contacts: null };
  sums.set(key, { spent: before.spent + amount, contacts: contacts === null ? before.contacts : (before.contacts ?? 0) + contacts });
};

/** An ad may be called only with emojis, and then nothing is left of its name. */
const keyOf = (ad: string) => simple(ad) || ad.trim();

/** The tests that the ads of the file may be of, by the name of the ad, the newest first. */
export function testsByAd(begun: readonly Begun[]) {
  const found = new Map<string, { test: Begun; number: AdRow['number'] }[]>();
  for (const test of begun.toSorted((a, b) => b.started_on.localeCompare(a.started_on))) {
    for (const { number } of test.ads) {
      const key = keyOf(adName(test.name, number));
      found.set(key, [...found.get(key) ?? [], { test, number }]);
    }
  }
  return (ad: string) => found.get(keyOf(ad)) ?? [];
}

/**
 * What bringing the rows would do. Each day goes to the accounts of its product, only if nothing says that it is there already: leaving a day
 * out can be put right, and money written twice is hard to see. The totals of each ad go to its test, only if the file has all of it.
 */
export function sortAds(rows: readonly AdSpend[], { begun, entries, picks, sure, today }: {
  begun: readonly Begun[]; /** Of the days of the file and of those tests. */ entries: readonly EntryRow[]; /** The product of each ad that isn't from the app. */ picks: ReadonlyMap<string, string>;
  /** The tests of which the person says that nothing was spent before the file begins. */ sure: ReadonlySet<string>; today: string;
}) {
  const dates = rows.map(({ day }) => day).sort();
  const [from = today, until = today] = [dates[0], dates.at(-1)];
  const testsOf = testsByAd(begun);
  const days = new Map<string, { product: string; day: string; amount: number }>();
  const totals = new Map<string, { test: Begun; ads: Map<AdRow['number'], Sum> }>();
  const names = new Map<string, string>();
  const unknown = new Map<string, Sum>();
  for (const row of rows) {
    const known = testsOf(row.ad);
    const key = keyOf(row.ad);
    if (known.length === 0) {
      names.set(key, names.get(key) ?? row.ad);
      add(unknown, key, row);
    }
    const mine = known.find(({ test }) => test.started_on <= row.day);
    if (mine !== undefined && (mine.test.stopped_on === null || row.day <= mine.test.stopped_on)) {
      const of = totals.get(mine.test.id) ?? { test: mine.test, ads: new Map<AdRow['number'], Sum>() };
      add(of.ads, mine.number, row);
      totals.set(mine.test.id, of);
    }
    const product = known[0]?.test.product ?? picks.get(key);
    if (product === undefined || row.amount === 0) continue;
    const at = `${product} ${row.day}`;
    days.set(at, { product, day: row.day, amount: (days.get(at)?.amount ?? 0) + row.amount });
  }

  const cancelled = new Set(entries.map(({ reverses }) => reverses));
  const written = entries.filter(({ type, reverses }) => type === 'ad_spend' && reverses === null);
  const live = written.filter(({ id }) => !cancelled.has(id));
  const isWritten = ({ product, day, amount }: { product: string; day: string; amount: number }) => live.some((entry) => entry.product_id === product && entry.day === day)
    || begun.some((test) => test.product === product && test.complete_to !== null && test.started_on <= day && day <= test.complete_to)
    // One written without its product may be this one.
    || live.filter((entry) => entry.product_id === null && entry.day === day).reduce((sum, { main_minor }) => sum + main_minor, 0) >= amount;

  const stateOf = ({ test, ads }: { test: Begun; ads: ReadonlyMap<AdRow['number'], Sum> }) => {
    const spentBefore = live.some(({ product_id, day }) => product_id === test.product && test.started_on <= day && day < from);
    const saved = test.ads.filter(({ number }) => ads.has(number));
    if (from > test.started_on && (spentBefore || !sure.has(test.id))) return { state: 'short' as const, asks: !spentBefore };
    if (saved.some(({ counted_on }) => counted_on !== null && counted_on > until)) return { state: 'older' as const, asks: false };
    const isSame = saved.every(({ number, spent_minor, contacts, counted_on }) => counted_on === until && spent_minor === ads.get(number)?.spent && contacts === ads.get(number)?.contacts);
    return { state: isSame ? 'same' as const : 'whole' as const, asks: from > test.started_on };
  };
  return {
    from,
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)).map((day) => ({
      ...day, state: day.day === today ? 'today' as const : isWritten(day) ? 'had' as const : 'fresh' as const,
      // Another one if the first was cancelled, and the same if only its answer was lost.
      nth: written.filter((entry) => entry.product_id === day.product && entry.day === day.day).length,
    })),
    tests: [...totals.values()].sort((a, b) => b.test.started_on.localeCompare(a.test.started_on))
      .map((one) => ({ test: one.test, ...stateOf(one), until, ads: [...one.ads].sort(([a], [b]) => a - b).map(([number, sum]) => ({ number, ...sum })) })),
    unknown: [...unknown].map(([key, sum]) => ({ key, name: names.get(key) ?? key, ...sum })),
  };
}
