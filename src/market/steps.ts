import { latest, type Source } from '../../supabase/functions/_shared/decision/facts.ts';
import { QUESTIONS } from '../../supabase/functions/_shared/decision/score.ts';
import type { Check } from './useChecks.ts';

/** The steps of a check, in order, and the pages each one looks at. The last one only asks. */
export const STEPS = { trends: ['trends_origin', 'trends_here'], abroad: ['amazon', 'tiktok'], offers: ['offers_here'], ads: ['ads_here'], about: [] } as const satisfies Record<string, readonly Source[]>;
export type StepId = keyof typeof STEPS;
/** `old` is something that was seen, but too long ago to count. `day` is when it was seen. */
export interface Step { id: StepId; state: 'done' | 'old' | 'todo'; day: string | null }

export function stepsOf({ observations, answers }: Pick<Check, 'observations' | 'answers'>, today: string): Step[] {
  const fresh = latest(observations, today);
  return (Object.keys(STEPS) as StepId[]).map((id): Step => {
    if (id === 'about') return { id, state: QUESTIONS.every((question) => answers[question] !== undefined) ? 'done' : 'todo', day: null };
    const sources: readonly Source[] = STEPS[id];
    const lastDays = sources.map((source) => observations.filter((seen) => seen.source === source).map(({ day }) => day).sort().at(-1));
    // What was seen first is what goes stale first.
    const [day = null] = lastDays.filter((last) => last !== undefined).sort();
    return { id, day, state: sources.every((source) => fresh[source] !== undefined) ? 'done' : lastDays.includes(undefined) ? 'todo' : 'old' };
  });
}
