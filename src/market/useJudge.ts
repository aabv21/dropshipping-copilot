import { type Verdict, verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useProfile } from '../profile/useProfile.ts';
import type { Check } from './useChecks.ts';

/** The answer for a product, with what is known today about it and about the person. */
export function useJudge(): (check: Check) => Verdict {
  const { data: profile } = useProfile();
  const today = dayOf(new Date());
  return (check) => verdict({ ...check, unwanted: profile?.niches_never.includes(check.niche) ?? false, ownAds: null, today });
}
