import { ENOUGH_PLACED, stopTestAt } from '../outcome.ts';
import type { Angle } from './write.ts';

/** What Meta says of an ad since it began. `spent` is null while nobody has written it. */
export interface AdResult { number: number; spent: number | null; contacts: number | null; stopped: boolean }

export interface Compared {
  number: number; spent: number; contacts: number; orders: number;
  /** What each of its orders cost. Null with none. */
  each: number | null;
  /** `ask` is an ad that would have to be turned off, if the orders that say no ad weren't its own. */
  state: 'best' | 'good' | 'early' | 'stop' | 'ask' | 'unwritten' | 'unknown' | 'stopped';
}

/** The same, with what it starts by telling. */
export type AdNow = Compared & { angle: Angle };

/** An ad gets this many tries. Fewer than the three orders of a whole test: with three ads, that would use up the limit first. */
const TRIES = 2;

/** From here on, an ad whose orders cost too much is turned off: what two orders may cost, and never its first coins when the product has no room for ads. One that is alone is the whole test. */
export const stopAdAt = ({ most, limit }: { most: number; limit: number }, ads: number): number => (ads < 2 ? stopTestAt({ most, limit }) : Math.max(TRIES * most, limit / 4 / ads));

/** How each ad goes against the others. `most` is what an order may cost, and `limit` what the whole test may lose. */
export function compareAds(ads: readonly AdResult[], placed: { byAd: ReadonlyMap<number, number>; untold: readonly unknown[] }, { most, limit }: { most: number | null; limit: number }): Compared[] {
  const known = ads.map(({ number, spent, contacts, stopped }) => {
    const orders = placed.byAd.get(number) ?? 0;
    return { number, spent: spent ?? 0, contacts: contacts ?? 0, orders, each: orders === 0 ? null : (spent ?? 0) / orders, isWritten: spent !== null, stopped };
  });
  const paysOff = ({ isWritten, stopped, orders, each }: (typeof known)[number]) => isWritten && !stopped && most !== null && orders >= ENOUGH_PLACED && each !== null && each <= most;
  const [best] = known.filter(paysOff).sort((a, b) => (a.each ?? 0) - (b.each ?? 0) || b.orders - a.orders);

  return known.map((ad): Compared => {
    const { isWritten, stopped, ...figures } = ad;
    const state = (): Compared['state'] => {
      if (stopped) return 'stopped';
      if (!isWritten) return 'unwritten';
      if (most === null) return 'unknown';
      if (paysOff(ad)) return ad === best ? 'best' : 'good';
      if (ad.spent < stopAdAt({ most, limit }, ads.length) || ad.spent <= most * ad.orders) return 'early';
      return ad.spent <= most * (ad.orders + placed.untold.length) ? 'ask' : 'stop';
    };
    return { ...figures, state: state() };
  });
}

/** What to do about them. With `isOver` none of those still on is worth it, so it is the whole test that has to stop. */
export function adviceOf<T extends Compared>(ads: readonly T[]): { stop: T[]; ask: T[]; isOver: boolean } {
  const on = ads.filter(({ state }) => state !== 'stopped');
  const stop = on.filter(({ state }) => state === 'stop');
  return { stop, ask: on.filter(({ state }) => state === 'ask'), isOver: stop.length > 0 && stop.length === on.length };
}
