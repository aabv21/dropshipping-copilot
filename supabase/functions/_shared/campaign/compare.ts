/** What Meta says of an ad since it began. `spent` is null while nobody has written it. */
export interface AdResult { number: number; spent: number | null; contacts: number | null; stopped: boolean }

export interface Compared {
  number: number; spent: number; contacts: number; orders: number;
  /** What each of its orders cost. Null with none. */
  each: number | null;
  /** `ask` is an ad that would have to be turned off, if the orders that say no ad weren't its own. */
  state: 'best' | 'good' | 'early' | 'stop' | 'ask' | 'unwritten' | 'unknown' | 'stopped';
}

/** With fewer orders, one more or one less changes everything. */
const ENOUGH_ORDERS = 3;
/** An ad gets this many tries. Fewer than the three orders of a whole test: with three ads, that would use up the limit first. */
const TRIES = 2;

/** From here on, an ad whose orders cost too much is turned off: what two orders may cost, and never its first coins when the product has no room for ads. */
export const stopAdAt = ({ most, limit }: { most: number; limit: number }, ads: number): number => Math.max(TRIES * most, limit / 4 / Math.max(1, ads));

/** How each ad goes against the others. `most` is what an order may cost, and `limit` what the whole test may lose. */
export function compareAds(ads: readonly AdResult[], placed: { byAd: ReadonlyMap<number, number>; untold: number }, { most, limit }: { most: number | null; limit: number }): Compared[] {
  const known = ads.map(({ number, spent, contacts, stopped }) => {
    const orders = placed.byAd.get(number) ?? 0;
    return { number, spent: spent ?? 0, contacts: contacts ?? 0, orders, each: orders === 0 ? null : (spent ?? 0) / orders, isWritten: spent !== null, stopped };
  });
  const paysOff = ({ isWritten, stopped, orders, each }: (typeof known)[number]) => isWritten && !stopped && most !== null && orders >= ENOUGH_ORDERS && each !== null && each <= most;
  const [best] = known.filter(paysOff).sort((a, b) => (a.each ?? 0) - (b.each ?? 0) || b.orders - a.orders);

  return known.map((ad): Compared => {
    const { isWritten, stopped, ...figures } = ad;
    const state = (): Compared['state'] => {
      if (stopped) return 'stopped';
      if (!isWritten) return 'unwritten';
      if (most === null) return 'unknown';
      if (paysOff(ad)) return ad === best ? 'best' : 'good';
      if (ad.spent < stopAdAt({ most, limit }, ads.length) || ad.spent <= most * ad.orders) return 'early';
      return ad.spent <= most * (ad.orders + placed.untold) ? 'ask' : 'stop';
    };
    return { ...figures, state: state() };
  });
}
