import type { NICHES } from './niches.ts';

type Niche = (typeof NICHES)[number];
/** What a person says explains how a test went. The table checks the same list. */
export const REASONS = ['product', 'price', 'ad', 'audience', 'delivery', 'supplier', 'unsure'] as const;
export type Reason = (typeof REASONS)[number];

/** A test that ended with an answer. */
export interface Result {
  test: string; product: string; niche: Niche;
  /** What it was sold for. Null when the person hadn't said. */
  price: number | null;
  outcome: 'won' | 'lost'; reason: Reason | null; finished_on: string;
}

/** Something the app learned from a person. The columns are named as in the database. */
export interface Lesson {
  id: string;
  /** A rule changes the score of the products it is about. A reminder only shows with them. */
  kind: 'rule' | 'reminder';
  /** What it is about: a category, or all of them, at a price or above, or at any. */
  niche: Niche | null; price_from: number | null;
  points: number; text: string; other_way: string;
  state: 'active' | 'paused' | 'refused';
  /** Said by the person, or proposed because it kept happening. */
  source: 'correction' | 'results'; reason: Reason | null; created_on: string;
}

/** What each rule adds or takes, and the most that all of them can. */
export const RULE_POINTS = 10;
const MOST_POINTS = 15;
/** So many different products with the same result are a pattern. */
const ENOUGH = 3;

type About = Pick<Result, 'niche' | 'price'>;

/** Whether a lesson is about a product. */
export const fits = ({ niche, price_from: from }: Pick<Lesson, 'niche' | 'price_from'>, product: About): boolean =>
  (niche === null || niche === product.niche) && (from === null || (product.price !== null && product.price >= from));

/** The result that says otherwise, for a rule. One the person wrote already knew of what came before it. */
export const againstOf = (lesson: Lesson, results: readonly Result[]): Result | undefined => results.find((result) =>
  lesson.kind === 'rule' && fits(lesson, result) && result.outcome === (lesson.points < 0 ? 'won' : 'lost') && (lesson.source === 'results' || result.finished_on >= lesson.created_on));

/** What a lesson does today. It is worked out each time and never stored: correcting the accounts can change a result, and then this. */
export const inForce = (lesson: Lesson, results: readonly Result[]): 'rule' | 'reminder' | 'off' =>
  (lesson.state !== 'active' ? 'off' : lesson.kind === 'rule' && againstOf(lesson, results) === undefined ? 'rule' : 'reminder');

export interface Learned { points: number; used: Lesson[]; reminders: Lesson[] }

/** What the app has to say of a product from what it learned. */
export function learned(lessons: readonly Lesson[], results: readonly Result[], product: About): Learned {
  const about = lessons.filter((lesson) => fits(lesson, product));
  const used = about.filter((lesson) => inForce(lesson, results) === 'rule');
  const points = used.reduce((sum, lesson) => sum + lesson.points, 0);
  return { points: Math.min(MOST_POINTS, Math.max(-MOST_POINTS, points)), used, reminders: about.filter((lesson) => inForce(lesson, results) === 'reminder') };
}

export interface Proposal { niche: Niche; outcome: Result['outcome']; reason: Reason | null; priceFrom: number | null; tests: string[] }

/** What keeps happening, and the app hasn't asked about: products of a category that lost for the same reason, or that won. */
export function proposals(results: readonly Result[], lessons: readonly Lesson[]): Proposal[] {
  const alike = new Map<string, Result[]>();
  for (const result of results) {
    const { outcome, niche, price } = result;
    const reason = outcome === 'won' ? null : result.reason;
    if (outcome === 'lost' && (reason === null || reason === 'unsure' || (reason === 'price' && price === null))) continue;
    const key = [outcome, niche, reason].join();
    alike.set(key, [...(alike.get(key) ?? []), { ...result, reason }]);
  }
  return [...alike.values()].flatMap((group) => {
    const [first] = group;
    if (first === undefined || new Set(group.map(({ product }) => product)).size < ENOUGH) return [];
    const { outcome, niche, reason } = first;
    const priceFrom = reason === 'price' ? Math.min(...group.map(({ price }) => price ?? Infinity)) : null;
    const isKnown = lessons.some((lesson) => lesson.source === 'results' && lesson.niche === niche && lesson.reason === reason);
    const isDenied = results.some((result) => result.outcome !== outcome && fits({ niche, price_from: priceFrom }, result));
    return isKnown || isDenied ? [] : [{ niche, outcome, reason, priceFrom, tests: group.map(({ test }) => test) }];
  });
}
