import { type ReactNode, type SyntheticEvent, useId, useState } from 'react';

import { latest } from '../../supabase/functions/_shared/decision/facts.ts';
import { type Answer, type Answers, QUESTIONS } from '../../supabase/functions/_shared/decision/score.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import type { Locale } from '../../supabase/functions/_shared/locale.ts';
import { dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import type { StepId } from './steps.ts';
import { type Check, useWriteCheck } from './useChecks.ts';
import { countryName, HERE, inSentence, pesos } from './words.ts';

export interface StepProps { check: Check; buttons: (busy: boolean) => ReactNode; onDone: () => void }

/** A question with a few answers to pick from. */
function Ask<T extends string>({ question, options, chosen, onPick, children }: { question: string; options: readonly (readonly [T, MessageKey])[]; chosen: T | undefined; onPick: (answer: T) => void; children?: ReactNode }) {
  const { t } = useI18n();
  const name = useId();
  return (
    <fieldset>
      <legend>{question}</legend>
      <div className="pick">
        {options.map(([value, label]) => <label key={value}><input type="radio" name={name} checked={chosen === value} onChange={() => { onPick(value); }} />{t(label)}</label>)}
      </div>
      {children}
    </fieldset>
  );
}

/** What is wrong with what was typed, beside its field if it is about one. */
type Problem = { field?: string; text: string } | null;

/** What every step shares: checking what was typed, saving it, and saying what went wrong with nothing lost. */
function StepForm({ buttons, problem, save, onDone, children }: Omit<StepProps, 'check'> & {
  problem: () => Problem; save: () => Promise<MessageKey | null>; children: (errorOf: (field: string) => string | null) => ReactNode;
}) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  const [wrong, setWrong] = useState<Problem>(null);
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = problem();
    setWrong(found);
    if (found === null) {
      void run(async () => {
        const failure = await save();
        if (failure === null) onDone();
        return failure;
      });
      return;
    }
    const input = event.currentTarget.elements.namedItem(found.field ?? '');
    if (input instanceof HTMLElement) input.focus();
  };
  const message = wrong === null ? error !== null && t(error) : wrong.field === undefined && wrong.text;
  return (
    <form className="form" noValidate onSubmit={submit}>
      {children((field) => (wrong?.field === field ? wrong.text : null))}
      {message !== false && <p className="neg" role="alert">{message}</p>}
      <div className="actions">{buttons(busy)}</div>
    </form>
  );
}

const TRENDS = [['up', 'trend.up'], ['same', 'trend.same'], ['down', 'trend.down'], ['none', 'trend.none']] as const;
const RANKS = [['best', 'rank.best'], ['listed', 'rank.listed'], ['none', 'rank.none']] as const;
const YES_NO = [['yes', 'say.yes'], ['no', 'say.no']] as const;

function TrendsForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { observe } = useWriteCheck();
  const { trends_origin, trends_here } = latest(check.observations, dayOf(new Date()));
  const [there, setThere] = useState(trends_origin?.trend);
  const [here, setHere] = useState(trends_here?.trend);
  return (
    <StepForm {...step} problem={() => (there === undefined || here === undefined ? { text: t('guide.both') } : null)}
      save={() => observe(check.id, [{ source: 'trends_origin', country: check.origin, trend: there ?? null }, { source: 'trends_here', country: HERE, trend: here ?? null }])}>
      {() => (
        <>
          <Ask question={t('step.trends.there', { country: inSentence(check.origin, i18n) })} options={TRENDS} chosen={there} onPick={setThere} />
          <Ask question={t('step.trends.here', { country: countryName(HERE, i18n) })} options={TRENDS} chosen={here} onPick={setHere} />
        </>
      )}
    </StepForm>
  );
}

function AbroadForm({ check, ...step }: StepProps) {
  const { t } = useI18n();
  const { observe } = useWriteCheck();
  const { amazon, tiktok } = latest(check.observations, dayOf(new Date()));
  const [rank, setRank] = useState(amazon?.rank);
  const [videos, setVideos] = useState(tiktok && (tiktok.found ? 'yes' : 'no'));
  return (
    <StepForm {...step} problem={() => (rank === undefined || videos === undefined ? { text: t('guide.both') } : null)}
      save={() => observe(check.id, [{ source: 'amazon', country: check.origin, rank: rank ?? null }, { source: 'tiktok', country: check.origin, found: videos === 'yes' }])}>
      {() => (
        <>
          <Ask question={t('step.amazon')} options={RANKS} chosen={rank} onPick={setRank} />
          <Ask question={t('step.tiktok')} options={YES_NO} chosen={videos} onPick={setVideos} />
        </>
      )}
    </StepForm>
  );
}

/** How many results a page says it has. Null when it isn't a whole number. */
function countOf(text: string, locale: Locale): number | null {
  const count = parseAmount(text, 'COP', locale);
  return count === null || count > 1_000_000 ? null : count;
}

function OffersForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { observe } = useWriteCheck();
  const { offers_here: seen } = latest(check.observations, dayOf(new Date()));
  const typedPrice = (minor: number | null | undefined) => (minor === null || minor === undefined ? '' : digits(pesos(minor, i18n)));
  const [typed, setTyped] = useState({ offers: seen === undefined ? '' : String(seen.offers), low: typedPrice(seen?.low), high: typedPrice(seen?.high) });
  const change = (part: Partial<typeof typed>) => { setTyped({ ...typed, ...part }); };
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
    <StepForm {...step} problem={problem} save={() => observe(check.id, [{ source: 'offers_here', country: HERE, offers, low, high }])}>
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
    </StepForm>
  );
}

function AdsForm({ check, ...step }: StepProps) {
  const { locale, t } = useI18n();
  const { observe } = useWriteCheck();
  const { ads_here: seen } = latest(check.observations, dayOf(new Date()));
  const [typed, setTyped] = useState(seen === undefined ? '' : String(seen.ads));
  const ads = countOf(typed, locale);
  return (
    <StepForm {...step} problem={() => (ads === null ? { field: 'ads', text: t('count.wrong') } : null)} save={() => observe(check.id, [{ source: 'ads_here', country: HERE, ads }])}>
      {(errorOf) => <Field label={t('ads.count')} name="ads" inputMode="numeric" autoComplete="off" value={typed} error={errorOf('ads')} onChange={({ target }) => { setTyped(target.value); }} />}
    </StepForm>
  );
}

const SURE = [...YES_NO, ['unknown', 'say.unknown']] as const satisfies readonly (readonly [Answer, MessageKey])[];

function AboutForm({ check, ...step }: StepProps) {
  const i18n = useI18n();
  const { t } = i18n;
  const { save } = useWriteCheck();
  const low = latest(check.observations, dayOf(new Date())).offers_here?.low ?? null;
  const [answers, setAnswers] = useState<Answers>(check.answers);
  const ask = (question: (typeof QUESTIONS)[number]) => (question === 'price' && low !== null ? t('q.price.more', { amount: pesos(low, i18n) }) : t(`q.${question}`));
  const problem = (): Problem => {
    const left = QUESTIONS.find((question) => answers[question] === undefined);
    return left === undefined ? null : { text: t('about.left', { question: ask(left) }) };
  };
  return (
    <StepForm {...step} problem={problem} save={() => save(check.id, Object.fromEntries(QUESTIONS.map((question) => [`q_${question}`, answers[question]])))}>
      {() => QUESTIONS.map((question) => (
        <Ask key={question} question={ask(question)} options={SURE} chosen={answers[question]} onPick={(answer) => { setAnswers({ ...answers, [question]: answer }); }}>
          {question === 'brand' && answers.brand === 'yes' && <p className="aside">{t('q.brand.warn')}</p>}
        </Ask>
      ))}
    </StepForm>
  );
}

export const FORMS: Record<StepId, (props: StepProps) => ReactNode> = { trends: TrendsForm, abroad: AbroadForm, offers: OffersForm, ads: AdsForm, about: AboutForm };
