import { useState } from 'react';

import { latest } from '../../supabase/functions/_shared/decision/facts.ts';
import type { Costs } from '../../supabase/functions/_shared/decision/verdict.ts';
import { ENOUGH_ORDERS } from '../../supabase/functions/_shared/kpis.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import type { Profile } from '../profile/useProfile.ts';
import { Field } from '../ui/Field.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useWhy, VerdictChip } from './Answer.tsx';
import { Ask, CheckForm, type Problem } from './CheckForm.tsx';
import { isMoney, MoneySaid, outOf } from './Money.tsx';
import { stepsOf } from './steps.ts';
import { type Check, useWriteCheck } from './useChecks.ts';
import type { Judge } from './useJudge.ts';
import type { Own } from './useOwnFigures.ts';
import { formatNumber, pesos } from './words.ts';

const SHARES = [['60', 'arrive.60'], ['70', 'arrive.70'], ['80', 'arrive.80'], ['other', 'arrive.other']] as const;
type Share = (typeof SHARES)[number][0];
const AMOUNTS = ['price', 'cost', 'shipping', 'back', 'fees'] as const;
type Amount = (typeof AMOUNTS)[number];

/** What one order costs and leaves. The answer changes while the person types. `last` is another product whose numbers are known: what it costs to send rarely changes. */
export function NumbersSheet({ check, last, judge, own, experience, onClose }: { check: Check; last: Check | undefined; judge: Judge; own: Own; experience: Profile['experience']; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { save } = useWriteCheck();
  const today = dayOf(new Date());
  const { costs } = check;
  const written = (minor: number | null | undefined) => (minor === null || minor === undefined ? '' : digits(pesos(minor, i18n)));
  const arrives = costs.arrives ?? last?.costs.arrives ?? 70;
  const lastShare = last === undefined || last.costs.fees === null || last.costs.price === null ? null : last.costs.fees / last.costs.price;
  const known: Share = SHARES.find(([share]) => share === String(arrives))?.[0] ?? 'other';
  const saved = {
    price: written(costs.price), cost: written(costs.cost), shipping: written(costs.shipping ?? last?.costs.shipping), back: written(costs.back ?? last?.costs.back),
    // Null while it follows the price.
    fees: costs.fees === null && lastShare !== null ? null : written(costs.fees),
    share: known, other: known === 'other' ? String(arrives) : '', resells: costs.resells,
  };
  const [changed, setChanged] = useState<Partial<typeof saved>>({});
  const typed = { ...saved, ...changed };
  const change = (part: typeof changed) => { setChanged({ ...changed, ...part }); };

  const price = parseAmount(typed.price, 'COP', locale);
  const texts = { ...typed, fees: typed.fees ?? (price === null || lastShare === null ? '' : written(Math.round(lastShare * price))) };
  const arrived = own.arrives ?? (typed.share === 'other' ? Number(/^\s*\d{1,3}\s*$/.test(typed.other) ? typed.other : 0) : Number(typed.share));
  const now: Costs = {
    price, cost: parseAmount(texts.cost, 'COP', locale), shipping: parseAmount(texts.shipping, 'COP', locale), back: parseAmount(texts.back, 'COP', locale),
    fees: parseAmount(texts.fees, 'COP', locale), arrives: arrived, resells: typed.resells,
  };
  const canArrive = arrived >= 1 && arrived <= 100;
  const isReadable = (name: Amount) => texts[name].trim() === '' || (now[name] !== null && !(name === 'price' && now.price === 0));

  const problem = (): Problem => {
    const wrong = AMOUNTS.find((name) => !isReadable(name));
    if (wrong !== undefined) return { field: wrong, text: amountProblem(texts[wrong], 'COP', i18n) };
    return canArrive ? null : { field: 'other', text: t('arrive.wrong') };
  };

  // Nothing is said until everything but the cost is there: a missing amount is not a zero.
  const isEnough = canArrive && AMOUNTS.every(isReadable) && AMOUNTS.every((name) => name === 'cost' || now[name] !== null);
  const verdict = judge({ ...check, costs: isEnough ? now : costs });
  const why = useWhy({ ...check, costs: isEnough ? now : costs }, verdict, stepsOf(check, today));

  const { low = null, high = null } = latest(check.observations, today).offers_here ?? {};
  // As much as was promised in the first steps: everything to who is starting, the less common to who has some sales, and nothing to who sells every week.
  const isNew = experience === 'starting' || experience === null;
  const example = (key: 'price' | 'cost' | 'shipping' | 'back' | 'fees', minor: number) => t(`numbers.${key}.what`, { amount: pesos(minor, i18n) });
  const uncommon = (key: 'back' | 'fees', minor: number) => (experience === 'experienced' ? null : example(key, minor));
  const fromLast = (name: 'shipping' | 'back') => (last !== undefined && last.costs[name] !== null && costs[name] === null && typed[name] === written(last.costs[name]) ? t('numbers.last', { name: last.name }) : null);
  const amount = (name: Amount, errorOf: (field: string) => string | null, hint: string | null = null) => (
    <Field label={t(`numbers.${name}`)} name={name} inputMode="decimal" autoComplete="off" value={texts[name]} hint={hint} error={errorOf(name)} onChange={({ target }) => { change({ [name]: target.value }); }} />
  );
  return (
    <Sheet title={t('numbers.title')} onClose={onClose}>
      <CheckForm problem={problem} save={() => save(check.id, now)} onDone={onClose} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('numbers.save')}</button>}>
        {(errorOf) => (
          <>
            {amount('price', errorOf, low === null || high === null ? (isNew ? example('price', 80_000) : null) : t('numbers.seen', { low: pesos(low, i18n), high: pesos(high, i18n) }))}
            <div className="pair">
              {amount('cost', errorOf, `${isNew ? `${example('cost', 25_000)} ` : ''}${t('numbers.cost.blank')}`)}
              {amount('shipping', errorOf, fromLast('shipping') ?? `${isNew ? `${example('shipping', 16_000)} ` : ''}${t('numbers.shipping.abroad')}`)}
              {amount('back', errorOf, fromLast('back') ?? uncommon('back', 12_000))}
              {amount('fees', errorOf, typed.fees === null && last !== undefined && lastShare !== null ? t('numbers.last.fees', { n: formatNumber(Math.round(lastShare * 1_000) / 10, i18n), name: last.name }) : uncommon('fees', 3_000))}
            </div>
            {own.arrives !== null ? <p>{t('arrive.own', { n: outOf(own.arrives, i18n) })}</p> : (
              <Ask question={t('arrive.ask')} options={SHARES} chosen={typed.share} onPick={(share) => { change({ share }); }}>
                {typed.share === 'other' && <Field label={t('arrive.hundred')} name="other" inputMode="numeric" autoComplete="off" value={typed.other} error={errorOf('other')} onChange={({ target }) => { change({ other: target.value }); }} />}
                <p className="muted small">{t('arrive.later', { n: ENOUGH_ORDERS })}</p>
              </Ask>
            )}
            <label className="choice"><input type="checkbox" checked={typed.resells} onChange={({ target }) => { change({ resells: target.checked }); }} /><span>{t('numbers.resells')}</span></label>
            <div className="aside live">
              <p aria-live="polite">{isEnough ? <VerdictChip verdict={verdict} /> : t('numbers.more')}</p>
              {isEnough && (isMoney(verdict) ? <MoneySaid check={{ ...check, costs: now }} verdict={verdict} own={own} /> : <p>{why}</p>)}
            </div>
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
