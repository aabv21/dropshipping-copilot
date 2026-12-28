import { budgetBand } from '../budget.ts';
import { type Evidence, evidence, latest, type Observation, SOURCES } from './facts.ts';
import { CHEAPEST, type Lines, maxProductCost, minPrice, unitEconomics, works } from './money.ts';
import { type Answers, opportunity, QUESTIONS, type Score } from './score.ts';

/** From this score on, a product is worth a closer look. */
export const ENOUGH_SCORE = 65;

/** What the person has filled in so far. */
export type Costs = { [K in Exclude<keyof Lines, 'resells'>]: number | null } & { resells: boolean };

export interface Case {
  observations: readonly Observation[]; answers: Answers; costs: Costs; permit: 'confirmed' | 'not_needed' | null;
  /** Of a kind the person said they never want to sell. */
  unwanted: boolean;
  /** What they really pay in ads for each order, once they know it. */
  ownAds: number | null;
  /** The points of what the app learned from them, for this product. */
  learned: number;
  today: string;
}

export type Verdict = { evidence: Evidence; score: Score } & (
  | { key: 'discard'; why: 'unwanted' }
  /** `lines` is the account at the highest price seen. */
  | { key: 'discard'; why: 'loses'; lines: Lines }
  | { key: 'missing'; why: 'evidence' | 'price' | 'answers' | 'pages' }
  | { key: 'wait'; why: 'score' | 'permit' }
  /** `maxCost` is null while the price, the shipping or how many arrive are missing. */
  | { key: 'promising'; maxCost: number | null }
  | { key: 'test'; lines: Lines; adRoom: number }
  /** `maxCost` is null when no product is cheap enough for that price. */
  | { key: 'wait'; why: 'money'; lines: Lines; maxCost: number | null; minPrice: number | null }
);

/** The account of a product, once everything but its cost is known. */
export function account({ price, fees, shipping, back, arrives, resells }: Costs): Omit<Lines, 'cost'> | null {
  if (price === null || fees === null || shipping === null || back === null || arrives === null) return null;
  return { price, fees, shipping, back, arrives, resells };
}

/** Whether to test a product. The first rule that applies wins, from what can't be fixed to what can. */
export function verdict({ observations, answers, costs, permit, unwanted, ownAds, learned, today }: Case): Verdict {
  const known = { evidence: evidence(observations, today), score: opportunity(observations, answers, today, learned) };
  if (unwanted) return { ...known, key: 'discard', why: 'unwanted' };

  const seen = latest(observations, today);
  const { low = null, high = null, offers = null } = seen.offers_here ?? {};
  const rest = account(costs);
  if (rest !== null && high !== null) {
    // With no cost yet, as if it were free: if it loses money even so, no supplier can fix it.
    const best = { ...rest, cost: costs.cost ?? 0, price: high, fees: Math.round((rest.fees / rest.price) * high) };
    if (unitEconomics(best).beforeAds < 0) return { ...known, key: 'discard', why: 'loses', lines: best };
  }
  if (known.evidence === 'weak') return { ...known, key: 'missing', why: 'evidence' };
  // When nobody sells it, there is no price but the one the person sets.
  if (low === null && (offers !== 0 || costs.price === null)) return { ...known, key: 'missing', why: 'price' };
  // Without them the score is low because nobody has said, not because it is bad.
  if (QUESTIONS.some((question) => answers[question] === undefined)) return { ...known, key: 'missing', why: 'answers' };
  if (known.score.total < ENOUGH_SCORE) return SOURCES.every((source) => seen[source] !== undefined) ? { ...known, key: 'wait', why: 'score' } : { ...known, key: 'missing', why: 'pages' };
  if (answers.permit !== 'no' && permit === null) return { ...known, key: 'wait', why: 'permit' };

  if (rest === null) return { ...known, key: 'promising', maxCost: null };
  const maxCost = maxProductCost(rest, ownAds);
  if (costs.cost === null && maxCost !== null) return { ...known, key: 'promising', maxCost };
  const lines = { ...rest, cost: costs.cost ?? 0 };
  if (costs.cost !== null && works(lines, ownAds)) return { ...known, key: 'test', lines, adRoom: unitEconomics(lines).adRoom };
  return { ...known, key: 'wait', why: 'money', lines, maxCost, minPrice: minPrice({ ...lines, cost: costs.cost ?? CHEAPEST }, ownAds) };
}

/** Which products to go for this month: the best scores among those worth it, as many as tests fit. With a small budget, only with strong data. */
export function forYou(products: readonly { id: string; verdict: Verdict }[], tests: number): Set<string> {
  const isSmall = budgetBand(tests) !== 'more';
  return new Set(products
    .filter(({ verdict: { key, evidence: level } }) => (key === 'test' || key === 'promising') && (level === 'strong' || (level === 'medium' && !isSmall)))
    .sort((a, b) => b.verdict.score.total - a.verdict.score.total)
    .slice(0, Math.max(0, tests))
    .map(({ id }) => id));
}
