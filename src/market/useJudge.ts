import { type Learned, learned } from '../../supabase/functions/_shared/lessons.ts';
import { type Verdict, verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useLearned } from '../lessons/useLessons.ts';
import { useProfile } from '../profile/useProfile.ts';
import type { Check } from './useChecks.ts';
import { type Own, useOwnFigures } from './useOwnFigures.ts';

export type Judge = (check: Check) => Verdict;
export interface Judging {
  judge: Judge; own: Own;
  /** What the app learned from the person that is about a product. */
  learnedOf: (check: Check) => Learned;
  /** What it would say if it had learned nothing. */
  without: Judge;
}

/** The answer for a product, with what is known today about it and about the person. Undefined until all of it is read: an answer that changes a moment later is worse than none. */
export function useJudge(): Judging | undefined {
  const { data: profile } = useProfile();
  const own = useOwnFigures();
  const known = useLearned();
  if (own === undefined || known === undefined) return undefined;
  const today = dayOf(new Date());
  const learnedOf = ({ niche, costs: { price } }: Check) => learned(known.lessons, known.results, { niche, price });
  const say = (check: Check, points: number) => verdict({
    ...check, today, ownAds: own.ads, learned: points,
    // What really happens with their orders takes the place of what they supposed.
    costs: { ...check.costs, arrives: own.arrives ?? check.costs.arrives },
    unwanted: profile?.niches_never.includes(check.niche) ?? false,
  });
  return { own, learnedOf, judge: (check) => say(check, learnedOf(check).points), without: (check) => say(check, 0) };
}
