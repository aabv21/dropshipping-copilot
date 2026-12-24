import { type ReactNode, type SyntheticEvent, useRef, useState } from 'react';

import { SUGGESTED_USD, testsAvailable } from '../../supabase/functions/_shared/budget.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney, parseAmount } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import { type Profile, type SaveError, useSaveProfile } from '../profile/useProfile.ts';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import type { Suggestion } from './useSuggestedBudget.ts';

/** More boxes than this would be too thin to count. */
const MAX_BOXES = 10;

/** How far the month goes, as a sentence and as a bar with one box per test. */
function TestsThatFit({ monthly, loss }: { monthly: number; loss: number }) {
  const { locale, t } = useI18n();
  const tests = testsAvailable({ monthly, spentThisMonth: 0, unspentRunning: 0, maxLossPerTest: loss });
  const spare = monthly - tests * loss;
  return (
    <div className="aside">
      <p>{t('budget.fits')} <strong>{t(tests === 1 ? 'budget.test.one' : 'budget.test.other', { n: tests })}</strong>.</p>
      {tests <= MAX_BOXES && (
        <div className="track tests" aria-hidden="true">
          {Array.from({ length: tests }, (_box, index) => <span key={index} style={{ flex: `${String(loss)} 0 0` }}>{index + 1}</span>)}
          {spare > 0 && <span className="spare" style={{ flex: `${String(spare)} 0 0` }} />}
        </div>
      )}
      {spare > 0 && <p className="muted small">{t('budget.spare', { amount: formatMoney({ minor: spare, currency: 'COP' }, locale) })}</p>}
    </div>
  );
}

/** Only what the person wrote; the rest still follows their saved budget or the suggestion. */
export type TypedBudget = { monthly?: string; loss?: string };

type Problems = { monthly?: string; loss?: string };

/**
 * The one place where the budget is set, in the first steps and later. `children` are the other buttons of the form, and
 * `draft` keeps what was typed for a screen that takes the form away and brings it back.
 */
export function BudgetForm({ profile, suggestion, draft, action, onSaved, children }: {
  profile: Profile; suggestion?: Suggestion | null | undefined; draft?: [TypedBudget, (typed: TypedBudget) => void];
  action: string; onSaved: () => void; children?: ReactNode;
}) {
  const { locale, t } = useI18n();
  const save = useSaveProfile();
  const { busy, error, run } = useTask<SaveError>();
  const pesos = (minor: number | undefined) => (minor === undefined ? '' : formatMoney({ minor, currency: 'COP' }, locale));
  const own = useState<TypedBudget>({});
  const [typed, setTyped] = draft ?? own;
  const monthlyText = typed.monthly ?? pesos(profile.monthly_test_budget ?? suggestion?.monthly);
  const lossText = typed.loss ?? pesos(profile.max_loss_per_test ?? suggestion?.maxLossPerTest);
  const [problems, setProblems] = useState<Problems>({});
  const monthlyInput = useRef<HTMLInputElement>(null);
  const lossInput = useRef<HTMLInputElement>(null);

  // Zero is no budget and no limit: null for both.
  const monthly = parseAmount(monthlyText, 'COP', locale) || null;
  const loss = parseAmount(lossText, 'COP', locale) || null;

  const check = (): Problems => {
    if (monthly === null) return { monthly: t('budget.amount') };
    if (loss === null) return { loss: t('budget.amount') };
    return loss > monthly ? { loss: t('budget.high', { amount: pesos(monthly) }) } : {};
  };
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const found = check();
    setProblems(found);
    if (found.monthly !== undefined) monthlyInput.current?.focus();
    else if (found.loss !== undefined) lossInput.current?.focus();
    else {
      void run(async () => {
        const failure = await save({ monthly_test_budget: monthly, max_loss_per_test: loss });
        if (failure === null) onSaved();
        return failure;
      });
    }
  };
  const hint = (usd: number, suggested: number | undefined, now: number | null) => (suggestion === null || suggestion === undefined || suggested !== now ? null : (
    <><Icon name="bulb" /><span>{t('budget.suggested', { usd, day: new Intl.DateTimeFormat(REGION[locale], { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(suggestion.day)) })}</span></>
  ));

  return (
    <form className="form" noValidate onSubmit={submit}>
      <div className="fields">
        <Field ref={monthlyInput} label={t('budget.month')} className="big" name="monthly" inputMode="decimal" autoComplete="off" value={monthlyText}
          error={problems.monthly ?? null} hint={hint(SUGGESTED_USD.monthly, suggestion?.monthly, monthly)}
          onChange={(event) => { setTyped({ ...typed, monthly: event.target.value }); setProblems({}); }} />
        <Field ref={lossInput} label={t('budget.loss')} className="big" name="loss" inputMode="decimal" autoComplete="off" value={lossText}
          error={problems.loss ?? null} hint={hint(SUGGESTED_USD.maxLossPerTest, suggestion?.maxLossPerTest, loss)}
          onChange={(event) => { setTyped({ ...typed, loss: event.target.value }); setProblems({}); }} />
      </div>
      {monthly !== null && loss !== null && loss <= monthly && <TestsThatFit monthly={monthly} loss={loss} />}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" aria-disabled={busy}>{action}</button>
        {children}
      </div>
    </form>
  );
}
