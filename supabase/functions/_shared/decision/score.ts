import { latest, type Observation, type Trend } from './facts.ts';

export type Answer = 'yes' | 'no' | 'unknown';
/** What the person is asked about the product. `parts` is a battery or sizes. */
export const QUESTIONS = ['video', 'home', 'price', 'big', 'parts', 'permit', 'brand'] as const;
export type Answers = Partial<Record<(typeof QUESTIONS)[number], Answer>>;

/** What each part is worth. They add up to 100. */
export const PART_MAX = { demand: 25, momentum: 20, gap: 25, fit: 20, logistics: 10 } as const;
export type ScorePart = keyof typeof PART_MAX;
export interface Score { total: number; parts: Record<ScorePart, number>; /** What the app learned from the person adds or takes. */ learned: number; /** Few sell it here, but nobody seems to want it either. */ capped: boolean }

// How the points of each part are given: a starting point, to be corrected with what real tests teach.
const DEMAND = { trend: { up: 7, same: 7, down: 3, none: 0 }, amazon: { best: 11, listed: 5, none: 0 }, tiktok: 7 } as const;
const MOMENTUM = { origin: { up: 14, same: 7, down: 0, none: 0 }, here: { up: 6, same: 3, down: 0, none: 0 } } as const satisfies Record<string, Record<Trend, number>>;
/** Up to this many, these points. More than the last one, none. */
const OFFERS = [[10, 15], [30, 11], [100, 6], [300, 3]] as const;
const ADS = [[3, 10], [10, 6], [30, 3]] as const;
const GOOD = { video: ['yes', 6], home: ['yes', 7], price: ['yes', 7], big: ['no', 7], parts: ['no', 3] } as const;

const upTo = (steps: readonly (readonly [number, number])[], count: number) => steps.find(([most]) => count <= most)?.[1] ?? 0;

/** From 0 to 100, to compare products with each other. It is not a probability. `learned` comes from `lessons.ts`. */
export function opportunity(observations: readonly Observation[], answers: Answers, today: string, learned = 0): Score {
  const { trends_origin: origin, trends_here: here, amazon, tiktok, offers_here: offers, ads_here: ads } = latest(observations, today);
  const points = (question: keyof typeof GOOD) => {
    const [good, worth] = GOOD[question];
    const answer = answers[question];
    // Not being sure is worth half: neither a yes nor a no.
    return answer === good ? worth : answer === 'unknown' ? Math.floor(worth / 2) : 0;
  };
  const room = (offers === undefined ? 0 : upTo(OFFERS, offers.offers)) + (ads === undefined ? 0 : upTo(ADS, ads.ads));
  const isWanted = (here !== undefined && here.trend !== 'none') || (ads !== undefined && ads.ads > 0);
  const half = Math.floor(PART_MAX.gap / 2);
  const parts = {
    demand: (origin === undefined ? 0 : DEMAND.trend[origin.trend]) + (amazon === undefined ? 0 : DEMAND.amazon[amazon.rank]) + (tiktok?.found === true ? DEMAND.tiktok : 0),
    momentum: (origin === undefined ? 0 : MOMENTUM.origin[origin.trend]) + (here === undefined ? 0 : MOMENTUM.here[here.trend]),
    gap: isWanted ? room : Math.min(room, half),
    fit: points('video') + points('home') + points('price'),
    logistics: points('big') + points('parts'),
  };
  const seen = Object.values(parts).reduce((sum, part) => sum + part, 0);
  const total = Math.min(100, Math.max(0, seen + learned));
  // Not having looked for who wants it is not the same as nobody wanting it.
  return { total, parts, learned: total - seen, capped: here?.trend === 'none' && !isWanted && room > half };
}
