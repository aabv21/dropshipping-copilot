import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { TARGET_MARGIN } from '../../supabase/functions/_shared/decision/money.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { ENOUGH_PLACED, mostPerOrder } from '../../supabase/functions/_shared/outcome.ts';
import { useBudget } from '../budget/useBudget.ts';
import { useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import type { Problem } from '../market/CheckForm.tsx';
import type { Check } from '../market/useChecks.ts';
import type { Own } from '../market/useOwnFigures.ts';
import { pesos } from '../market/words.ts';
import type { Profile } from '../profile/useProfile.ts';
import { Field } from '../ui/Field.tsx';

/** So many days of ads are the usual test: what is suggested to spend each day comes from here. */
const DAYS = 6;
/** Longer than this it isn't a test, and its last day would be a date nobody expects. */
const MOST_DAYS = 365;

/** What may be lost in a test and what is spent each day: its two fields, what was typed and what is wrong with it. They start with `before`, or with the limit of the person's budget. */
export function useSpend({ max_loss_per_test: suggested }: Profile, before: { limit: number; daily: number } | null = null) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const written = (minor: number) => digits(pesos(minor, i18n));
  const first = before ?? (suggested === null ? null : { limit: suggested, daily: Math.max(1_000, Math.round(suggested / DAYS / 1_000) * 1_000) });
  const [limitText, setLimit] = useState(first === null ? '' : written(first.limit));
  const [dailyText, setDaily] = useState(first === null ? '' : written(first.daily));
  const limit = parseAmount(limitText, 'COP', locale) ?? 0;
  const daily = parseAmount(dailyText, 'COP', locale) ?? 0;
  const days = daily === 0 ? 0 : Math.floor(limit / daily);
  const left = useBudget();

  const wrong = (): Problem => {
    if (limit === 0) return { field: 'limit', text: amountProblem(limitText, 'COP', i18n) };
    if (daily === 0) return { field: 'daily', text: amountProblem(dailyText, 'COP', i18n) };
    if (daily > limit) return { field: 'daily', text: t('start.daily.over', { amount: pesos(limit, i18n) }) };
    return days > MOST_DAYS ? { field: 'daily', text: t('start.daily.little', { amount: pesos(Math.ceil(limit / MOST_DAYS), i18n) }) } : null;
  };
  const fields = (errorOf: (field: string) => string | null): ReactNode => (
    <>
      <Field label={t('start.limit')} className="big" name="limit" inputMode="decimal" autoComplete="off" value={limitText} error={errorOf('limit')} hint={t('start.limit.what')} onChange={({ target }) => { setLimit(target.value); }} />
      <Field label={t('start.daily')} className="big" name="daily" inputMode="decimal" autoComplete="off" value={dailyText} error={errorOf('daily')}
        hint={days === 0 ? null : t(days === 1 ? 'start.days.one' : 'start.days.other', { n: days })} onChange={({ target }) => { setDaily(target.value); }} />
      {left && limit > left.free && <p>{t('start.over', { free: pesos(Math.max(0, left.free), i18n) })}</p>}
    </>
  );
  return { limit, daily, wrong, fields };
}

/** What an order of this product may cost in ads: with the person's own deliveries, once there are enough. */
export const mostOf = ({ costs }: Check, own: Own) => mostPerOrder({ ...costs, arrives: own.arrives ?? costs.arrives });

/** That figure and where it comes from, or what is missing to know it. `numbers` is where they are written. With a `limit` for very few orders, it says what can't be known: never to raise it. */
export function MostPerOrder({ most, limit, numbers }: { most: number | null; limit: number; numbers: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (most === null) {
    return (
      <>
        <p>{t('start.most.unknown')}</p>
        <div className="actions"><Link className="btn" to={numbers} replace preventScrollReset>{t('money.fill')}</Link></div>
      </>
    );
  }
  if (most === 0) return <p>{t('start.most.none')}</p>;
  const pays = Math.floor(limit / most);
  return (
    <>
      <p>{t('start.most')}</p>
      <p className="figure num">{pesos(most, i18n)}</p>
      <p className="muted small">{t('start.most.what', { n: TARGET_MARGIN })}</p>
      {limit > 0 && pays < ENOUGH_PLACED && <p>{pays === 0 ? t('start.few.none') : t('start.few', { n: pays, of: ENOUGH_PLACED })}</p>}
    </>
  );
}
