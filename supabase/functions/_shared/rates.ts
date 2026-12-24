/** Pesos per dollar on a day, written `YYYY-MM-DD`. */
export type Rate = { day: string; rate: number };

const MAX_AGE_MS = 5 * 24 * 60 * 60 * 1_000;

/** The rate of `day`, or the latest of the five days before it. Older than that is no rate: better none than a wrong one. */
export function rateFor(day: string, rates: readonly Rate[]): Rate | null {
  let latest: Rate | null = null;
  for (const rate of rates) {
    if (rate.day <= day && (latest === null || rate.day > latest.day)) latest = rate;
  }
  return latest !== null && Date.parse(day) - Date.parse(latest.day) <= MAX_AGE_MS ? latest : null;
}
