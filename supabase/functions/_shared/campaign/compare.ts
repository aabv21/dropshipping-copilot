import { ENOUGH_PLACED, stopTestAt } from '../outcome.ts';
import type { Angle } from './write.ts';

/** What Meta says of an ad since it began. `spent` is null while nobody has written it. */
export interface AdResult { number: number; spent: number | null; contacts: number | null; stopped: boolean }

export interface Compared {
  number: number; spent: number; contacts: number; orders: number;
  /** What each of its orders cost. Null with none. */
  each: number | null;
  /**
   * `ask` is an ad that would have to be turned off, if the orders that say no ad weren't its own. `again` is one that was turned off and
   * pays off: orders are often written down days later.
   */
  state: 'best' | 'good' | 'early' | 'stop' | 'ask' | 'unwritten' | 'unknown' | 'stopped' | 'again';
}

/** The same, with what it starts by telling. */
export type AdNow = Compared & { angle: Angle };

/** An ad gets this many tries. Fewer than the three orders of a whole test: with three ads, that would use up the limit first. */
const TRIES = 2;

/** From here on, an ad whose orders cost too much is turned off: what two orders may cost, and never its first coins when the product has no room for ads. The only one of those `on` is the whole test. */
export const stopAdAt = ({ most, limit }: { most: number; limit: number }, on: number): number => (on < 2 ? stopTestAt({ most, limit }) : Math.max(TRIES * most, limit / 4 / on));

/** How each ad goes against the others. `most` is what an order may cost, and `limit` what the whole test may lose. */
export function compareAds(ads: readonly AdResult[], placed: { byAd: ReadonlyMap<number, number>; untold: readonly unknown[] }, { most, limit }: { most: number | null; limit: number }): Compared[] {
  const known = ads.map(({ number, spent, contacts, stopped }) => {
    const orders = placed.byAd.get(number) ?? 0;
    return { number, spent: spent ?? 0, contacts: contacts ?? 0, orders, each: orders === 0 ? null : (spent ?? 0) / orders, isWritten: spent !== null, stopped };
  });
  const paysOff = ({ isWritten, stopped, orders, each }: (typeof known)[number]) => isWritten && !stopped && most !== null && orders >= ENOUGH_PLACED && each !== null && each <= most;
  const on = known.filter(({ stopped }) => !stopped).length;
  const [best] = known.filter(paysOff).sort((a, b) => (a.each ?? 0) - (b.each ?? 0) || b.orders - a.orders);

  return known.map((ad): Compared => {
    const { isWritten, stopped, ...figures } = ad;
    const state = (): Compared['state'] => {
      if (stopped) return isWritten && most !== null && ad.orders > 0 && ad.spent <= most * ad.orders ? 'again' : 'stopped';
      if (!isWritten) return 'unwritten';
      if (most === null) return 'unknown';
      if (paysOff(ad)) return ad === best ? 'best' : 'good';
      if (ad.spent < stopAdAt({ most, limit }, on) || ad.spent <= most * ad.orders) return 'early';
      return ad.spent <= most * (ad.orders + placed.untold.length) ? 'ask' : 'stop';
    };
    return { ...figures, state: state() };
  });
}

/** What to do about them. `others` is how many go on without those of `stop`. With `isOver` none is worth it, on or off, so it is the whole test that has to stop. */
export function adviceOf<T extends Compared>(ads: readonly T[]): { stop: T[]; ask: T[]; again: T[]; others: number; isOver: boolean } {
  const are = (wanted: Compared['state']) => ads.filter(({ state }) => state === wanted);
  const [stop, again] = [are('stop'), are('again')];
  const others = ads.length - are('stopped').length - again.length - stop.length;
  return { stop, ask: are('ask'), again, others, isOver: stop.length > 0 && others === 0 && again.length === 0 };
}
