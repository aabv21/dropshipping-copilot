import type { Angle } from '../../supabase/functions/_shared/campaign/write.ts';
import { type Lesson, type Reason, RULE_POINTS } from '../../supabase/functions/_shared/lessons.ts';
import { hasScore } from '../market/Answer.tsx';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import type { I18n } from '../i18n/index.ts';
import type { Check, Niche } from '../market/useChecks.ts';
import { pesos } from '../market/words.ts';

/** What the app could learn, before the person agrees. With no points, it can only be a reminder: nobody can say if it makes a product better or worse. */
export type Draft = Pick<Lesson, 'price_from' | 'points' | 'text' | 'other_way' | 'source' | 'reason'> & { niche: Niche };

/** The most that fits in a lesson. The table says the same. */
export const MOST_TEXT = 200;

/** The name of a category, to go inside a sentence. */
const nicheName = (niche: Niche, { t }: I18n) => t(`niche.${niche}`).toLocaleLowerCase();

/** "los productos de cocina desde $ 92.900": the products a lesson is about. */
export function sayAbout({ niche, price_from: from }: Pick<Lesson, 'niche' | 'price_from'>, i18n: I18n): string {
  const { t } = i18n;
  const what = niche === null ? t('lesson.about.all') : t('lesson.about', { niche: nicheName(niche, i18n) });
  return from === null ? what : `${what} ${t('lesson.about.from', { price: pesos(from, i18n) })}`;
}

/** What a lesson does to those products. */
export const sayEffect = (lesson: Pick<Lesson, 'niche' | 'price_from' | 'points'>, i18n: I18n): string =>
  i18n.t(lesson.points === 0 ? 'lesson.reminder.what' : lesson.points < 0 ? 'lesson.rule.down' : 'lesson.rule.up', { about: sayAbout(lesson, i18n), n: RULE_POINTS });

/** What a test that lost teaches, by what the person thinks explains it. Null when they don't know. `least` is the ad that sold least in it. */
export function draftOfReason(reason: Reason | null, niche: Niche, price: number | null, source: Lesson['source'], i18n: I18n, least: Angle | null = null): Draft | null {
  if (reason === null || reason === 'unsure' || (reason === 'price' && price === null)) return null;
  const price_from = reason === 'price' ? price : null;
  const said = { niche: nicheName(niche, i18n), price: pesos(price_from ?? 0, i18n) };
  return { niche, price_from, points: -RULE_POINTS, source, reason, text: i18n.t(`lesson.${reason}`, said), other_way: reason === 'ad' && least !== null ? i18n.t('lesson.ad.least', { ad: i18n.t(`camp.angle.${least}`) }) : i18n.t(`lesson.${reason}.way`, said) };
}

export function draftOfWins(niche: Niche, i18n: I18n): Draft {
  const said = { niche: nicheName(niche, i18n) };
  return { niche, price_from: null, points: RULE_POINTS, source: 'results', reason: null, text: i18n.t('lesson.won', said), other_way: i18n.t('lesson.won.way', said) };
}

/** What "this isn't right" teaches. Null when the person didn't say enough. `limit` is what they may lose in a test. */
export function draftOfCorrection(about: string, note: string, { niche }: Check, verdict: Verdict, limit: number | null, i18n: I18n): Draft | null {
  const draft = { niche, price_from: null, source: 'correction', reason: null } as const;
  const said = { niche: nicheName(niche, i18n), limit: limit === null ? '' : pesos(Math.round(limit / 2), i18n) };
  const { t } = i18n;
  const isGood = verdict.key === 'test' || verdict.key === 'promising';
  if (about === 'not_here' || (about === 'answer' && isGood)) return { ...draft, points: -RULE_POINTS, text: t('lesson.less', said), other_way: t(limit === null ? 'lesson.less.half' : 'lesson.less.way', said) };
  if (about === 'answer' && hasScore(verdict) && 'why' in verdict && verdict.why === 'score') return { ...draft, points: RULE_POINTS, text: t('lesson.more', said), other_way: t('lesson.more.way', said) };
  if (about === 'price') return { ...draft, points: 0, text: t('lesson.prices', said), other_way: t('lesson.prices.way', said) };
  if (about === 'costs') return { ...draft, points: 0, text: t('lesson.costs', said), other_way: t('lesson.costs.way', said) };
  return note === '' ? null : { ...draft, points: 0, text: note.slice(0, MOST_TEXT), other_way: '' };
}
