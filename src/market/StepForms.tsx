import { type ReactNode, useState } from 'react';

import { latest } from '../../supabase/functions/_shared/decision/facts.ts';
import { type Answer, type Answers, QUESTIONS } from '../../supabase/functions/_shared/decision/score.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import type { Locale } from '../../supabase/functions/_shared/locale.ts';
import { dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { Field } from '../ui/Field.tsx';
import { Ask, CheckForm, type Problem } from './CheckForm.tsx';
import type { StepId } from './steps.ts';
import { type Check, useWriteCheck } from './useChecks.ts';
import { HERE, inSentence, pesos } from './words.ts';

// Each form keeps only what changed in it. The rest follows what is saved, which another device may have moved on.

export interface StepProps { check: Check; buttons: (busy: boolean) => ReactNode; onDone: () => void }

const TRENDS = [['up', 'trend.up'], ['same', 'trend.same'], ['down', 'trend.down'], ['none', 'trend.none']] as const;
type Trend = (typeof TRENDS)[number][0];
const RANKS = [['best', 'rank.best'], ['listed', 'rank.listed'], ['none', 'rank.none']] as const;
const YES_NO = [['yes', 'say.yes'], ['no', 'say.no']] as const;

function TrendsForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { observe } = useWriteCheck();
  const { trends_origin, trends_here } = latest(check.observations, dayOf(new Date()));
  const [picked, setPicked] = useState<{ there?: Trend; here?: Trend }>({});
  const { there = trends_origin?.trend, here = trends_here?.trend } = picked;
  return (
    <CheckForm {...step} problem={() => (there === undefined || here === undefined ? { text: t('guide.both') } : null)}
      save={() => observe(check.id, [{ source: 'trends_origin', country: check.origin, trend: there ?? null }, { source: 'trends_here', country: HERE, trend: here ?? null }])}>
      {() => (
        <>
          <Ask question={t('step.trends.there', { country: inSentence(check.origin, i18n) })} options={TRENDS} chosen={there} onPick={(trend) => { setPicked({ ...picked, there: trend }); }} />
          <Ask question={t('step.trends.here')} options={TRENDS} chosen={here} onPick={(trend) => { setPicked({ ...picked, here: trend }); }} />
        </>
      )}
    </CheckForm>
  );
}

function AbroadForm({ check, ...step }: StepProps) {
  const { t } = useI18n();
  const { observe } = useWriteCheck();
  const { amazon, tiktok } = latest(check.observations, dayOf(new Date()));
  const [picked, setPicked] = useState<{ rank?: (typeof RANKS)[number][0]; videos?: (typeof YES_NO)[number][0] }>({});
  const { rank = amazon?.rank, videos = tiktok && (tiktok.found ? 'yes' : 'no') } = picked;
  return (
    <CheckForm {...step} problem={() => (rank === undefined || videos === undefined ? { text: t('guide.both') } : null)}
      save={() => observe(check.id, [{ source: 'amazon', country: check.origin, rank: rank ?? null }, { source: 'tiktok', country: check.origin, found: videos === 'yes' }])}>
      {() => (
        <>
          <Ask question={t('step.amazon')} options={RANKS} chosen={rank} onPick={(answer) => { setPicked({ ...picked, rank: answer }); }} />
          <Ask question={t('step.tiktok')} options={YES_NO} chosen={videos} onPick={(answer) => { setPicked({ ...picked, videos: answer }); }} />
        </>
      )}
    </CheckForm>
  );
}

/** How many results a page says it has, typed or copied as it writes it: "~57 resultados". Null when it isn't a whole number. */
function countOf(text: string, locale: Locale): number | null {
  const count = parseAmount(text.replace(/^\s*[~≈+]\s*/, '').replace(/\s+(?:resultados?|results?)\s*$/i, ''), 'COP', locale);
  return count === null || count > 1_000_000 ? null : count;
}

/** Whether what someone said about paying more than one price is also an answer about another. */
const holds = (answer: Answer | undefined, was: number | null, now: number | null) =>
  answer === undefined || was === null || now === null || was === now || (answer === 'yes' && now < was) || (answer === 'no' && now > was);

function OffersForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { observe, save } = useWriteCheck();
  const { offers_here: seen } = latest(check.observations, dayOf(new Date()));
  const typedPrice = (minor: number | null | undefined) => (minor === null || minor === undefined ? '' : digits(pesos(minor, i18n)));
  const saved = { offers: seen === undefined ? '' : String(seen.offers), low: typedPrice(seen?.low), high: typedPrice(seen?.high) };
  const [changed, setChanged] = useState<Partial<typeof saved>>({});
  const typed = { ...saved, ...changed };
  const change = (part: typeof changed) => { setChanged({ ...changed, ...part }); };
  const offers = countOf(typed.offers, locale);
  const [low, high] = offers === 0 ? [null, null] : [parseAmount(typed.low, 'COP', locale), parseAmount(typed.high, 'COP', locale)];

  const problem = (): Problem => {
    if (offers === null) return { field: 'offers', text: t('count.wrong') };
    if (offers === 0) return null;
    if (low === null || low === 0) return { field: 'low', text: amountProblem(typed.low, 'COP', i18n) };
    if (high === null) return { field: 'high', text: amountProblem(typed.high, 'COP', i18n) };
    return low > high ? { field: 'low', text: t('offers.order') } : null;
  };
  return (
    <CheckForm {...step} problem={problem} save={async () => (holds(check.answers.price, seen?.low ?? null, low) ? null : await save(check.id, { q_price: null })) ?? observe(check.id, [{ source: 'offers_here', country: HERE, offers, low, high }])}>
      {(errorOf) => (
        <>
          <Field label={t('offers.count')} name="offers" inputMode="numeric" autoComplete="off" value={typed.offers} hint={t('offers.like')} error={errorOf('offers')} onChange={({ target }) => { change({ offers: target.value }); }} />
          {offers !== 0 && (
            <div className="pair">
              <Field label={t('offers.low')} name="low" inputMode="decimal" autoComplete="off" value={typed.low} error={errorOf('low')} onChange={({ target }) => { change({ low: target.value }); }} />
              <Field label={t('offers.high')} name="high" inputMode="decimal" autoComplete="off" value={typed.high} error={errorOf('high')} onChange={({ target }) => { change({ high: target.value }); }} />
            </div>
          )}
        </>
      )}
    </CheckForm>
  );
}

function AdsForm({ check, ...step }: StepProps) {
  const { locale, t } = useI18n();
  const { observe } = useWriteCheck();
  const { ads_here: seen } = latest(check.observations, dayOf(new Date()));
  const [changed, setChanged] = useState<string | null>(null);
  const typed = changed ?? (seen === undefined ? '' : String(seen.ads));
  const ads = countOf(typed, locale);
  return (
    <CheckForm {...step} problem={() => (ads === null ? { field: 'ads', text: t('count.wrong') } : null)} save={() => observe(check.id, [{ source: 'ads_here', country: HERE, ads }])}>
      {(errorOf) => <Field label={t('ads.count')} name="ads" inputMode="numeric" autoComplete="off" value={typed} error={errorOf('ads')} onChange={({ target }) => { setChanged(target.value); }} />}
    </CheckForm>
  );
}

const SURE = [...YES_NO, ['unknown', 'say.unknown']] as const satisfies readonly (readonly [Answer, MessageKey])[];

function AboutForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { save } = useWriteCheck();
  const low = latest(check.observations, dayOf(new Date())).offers_here?.low ?? null;
  const [picked, setPicked] = useState<Answers>({});
  const answers: Answers = { ...check.answers, ...picked };
  const ask = (question: (typeof QUESTIONS)[number]) => (question === 'price' && low !== null ? t('q.price.more', { amount: pesos(low, i18n) }) : t(`q.${question}`));
  const problem = (): Problem => {
    const left = QUESTIONS.find((question) => answers[question] === undefined);
    return left === undefined ? null : { text: t('about.left', { question: ask(left) }) };
  };
  return (
    <CheckForm {...step} problem={problem} save={() => save(check.id, Object.fromEntries(QUESTIONS.map((question) => [`q_${question}`, answers[question]])))}>
      {() => QUESTIONS.map((question) => (
        <Ask key={question} question={ask(question)} options={SURE} chosen={answers[question]} onPick={(answer) => { setPicked({ ...picked, [question]: answer }); }}>
          {question === 'brand' && answers.brand === 'yes' && <p className="aside">{t('q.brand.warn')}</p>}
        </Ask>
      ))}
    </CheckForm>
  );
}

export const FORMS: Record<StepId, (props: StepProps) => ReactNode> = { trends: TrendsForm, abroad: AbroadForm, offers: OffersForm, ads: AdsForm, about: AboutForm };
