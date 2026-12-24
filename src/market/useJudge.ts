import { type Judging, judging } from '../../supabase/functions/_shared/known.ts';
import { dayOf } from '../i18n/dates.ts';
import { useLearned } from '../lessons/useLessons.ts';
import { useProfile } from '../profile/useProfile.ts';
import { useOwnFigures } from './useOwnFigures.ts';

export type { Judge, Judging } from '../../supabase/functions/_shared/known.ts';

/** The answer for a product, with what is known today about it and about the person. Undefined until all of it is read: an answer that changes a moment later is worse than none. */
export function useJudge(): Judging | undefined {
  const { data: profile } = useProfile();
  const own = useOwnFigures();
  const known = useLearned();
  if (own === undefined || known === undefined) return undefined;
  return judging({ ...known, own, never: profile?.niches_never ?? [], today: dayOf(new Date()) });
}
