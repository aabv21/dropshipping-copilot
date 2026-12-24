import { type Verdict, verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useProfile } from '../profile/useProfile.ts';
import type { Check } from './useChecks.ts';
import { type Own, useOwnFigures } from './useOwnFigures.ts';

export type Judge = (check: Check) => Verdict;

/** The answer for a product, with what is known today about it and about the person. Undefined until their own figures are read: an answer that changes a moment later is worse than none. */
export function useJudge(): { judge: Judge; own: Own } | undefined {
  const { data: profile } = useProfile();
  const own = useOwnFigures();
  const today = dayOf(new Date());
  return own && {
    own,
    judge: (check) => verdict({
      ...check, today, ownAds: own.ads,
      // What really happens with their orders takes the place of what they supposed.
      costs: { ...check.costs, arrives: own.arrives ?? check.costs.arrives },
      unwanted: profile?.niches_never.includes(check.niche) ?? false,
    }),
  };
}
