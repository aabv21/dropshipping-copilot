import { useState } from 'react';
import { Link } from 'react-router';

import { TARGET_MARGIN } from '../../supabase/functions/_shared/decision/money.ts';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { mostPerOrder } from '../../supabase/functions/_shared/outcome.ts';
import { useBudget } from '../budget/useBudget.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { useWhy } from '../market/Answer.tsx';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { stepsOf } from '../market/steps.ts';
import type { Check } from '../market/useChecks.ts';
import type { Own } from '../market/useOwnFigures.ts';
import { pesos } from '../market/words.ts';
import type { Profile } from '../profile/useProfile.ts';
import { Field } from '../ui/Field.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useWriteTest } from './useTests.ts';

/** So many days of ads are the usual test: what is suggested to spend each day comes from here. */
const DAYS = 6;

/** What may be lost and what to spend each day. When the app doesn't advise the test, it says why and asks to be sure. */
export function StartSheet({ check, verdict, own, profile, onDone, onClose }: { check: Check; verdict: Verdict; own: Own; profile: Profile; onDone: () => void; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { start } = useWriteTest();
  // One per panel, so saving again after a lost answer can't start two.
  const [id] = useState(() => crypto.randomUUID());
  const suggested = profile.max_loss_per_test;
  const written = (minor: number) => digits(pesos(minor, i18n));
  const [limitText, setLimit] = useState(suggested === null ? '' : written(suggested));
  const [dailyText, setDaily] = useState(suggested === null ? '' : written(Math.max(1_000, Math.round(suggested / DAYS / 1_000) * 1_000)));
  const [isSure, setIsSure] = useState(false);
  const why = useWhy(check, verdict, stepsOf(check, dayOf(new Date())));
  const limit = parseAmount(limitText, 'COP', locale) ?? 0;
  const daily = parseAmount(dailyText, 'COP', locale) ?? 0;
  const days = daily === 0 ? 0 : Math.floor(limit / daily);
  const left = useBudget();
  const most = mostPerOrder({ ...check.costs, arrives: own.arrives ?? check.costs.arrives });

  const problem = (): Problem => {
    if (limit === 0) return { field: 'limit', text: amountProblem(limitText, 'COP', i18n) };
    if (daily === 0) return { field: 'daily', text: amountProblem(dailyText, 'COP', i18n) };
    if (daily > limit) return { field: 'daily', text: t('start.daily.over', { amount: pesos(limit, i18n) }) };
    return verdict.key === 'test' || isSure ? null : { text: t('start.sure.missing') };
  };
  return (
    <Sheet title={t('start.go')} onClose={onClose}>
      <CheckForm problem={problem} save={() => start({ id, product_id: check.id, loss_limit: limit, daily }, check, verdict)} onDone={onDone}
        buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('start.do')}</button>}>
        {(errorOf) => (
          <>
            {verdict.key !== 'test' && (
              <div className="aside said">
                <p><strong>{t(`start.advice.${verdict.key}`)}</strong></p>
                <p>{why}</p>
                <label className="switch"><span>{t('start.sure')}</span><input type="checkbox" role="switch" checked={isSure} onChange={({ target }) => { setIsSure(target.checked); }} /></label>
              </div>
            )}
            <Field label={t('start.limit')} className="big" name="limit" inputMode="decimal" autoComplete="off" value={limitText} error={errorOf('limit')} hint={t('start.limit.what')} onChange={({ target }) => { setLimit(target.value); }} />
            <Field label={t('start.daily')} className="big" name="daily" inputMode="decimal" autoComplete="off" value={dailyText} error={errorOf('daily')}
              hint={days === 0 ? null : t(days === 1 ? 'start.days.one' : 'start.days.other', { n: days })} onChange={({ target }) => { setDaily(target.value); }} />
            {left && limit > left.free && <p>{t('start.over', { free: pesos(Math.max(0, left.free), i18n) })}</p>}
            <div className="aside said">
              {most === null ? (
                <>
                  <p>{t('start.most.unknown')}</p>
                  <div className="actions"><Link className="btn" to="?open=numbers" replace preventScrollReset>{t('money.fill')}</Link></div>
                </>
              ) : most === 0 ? <p>{t('start.most.none')}</p> : (
                <>
                  <p>{t('start.most')}</p>
                  <p className="figure num">{pesos(most, i18n)}</p>
                  <p className="muted small">{t('start.most.what', { n: TARGET_MARGIN })}</p>
                </>
              )}
            </div>
            <p>{t('start.told')} <strong>{t('start.you')}</strong></p>
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
