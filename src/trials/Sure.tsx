import { type ReactNode, useState } from 'react';

import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { useWhy } from '../market/Answer.tsx';
import type { Problem } from '../market/CheckForm.tsx';
import { stepsOf } from '../market/steps.ts';
import type { Check } from '../market/useChecks.ts';

/** When the app doesn't advise a test, it says why and asks to be sure: `advice` is what is shown, and `unsure` what is missing. */
export function useSure(check: Check, verdict: Verdict): { advice: ReactNode; unsure: Problem } {
  const { t } = useI18n();
  const [isSure, setIsSure] = useState(false);
  const why = useWhy(check, verdict, stepsOf(check, dayOf(new Date())));
  if (verdict.key === 'test') return { advice: null, unsure: null };
  return {
    unsure: isSure ? null : { text: t('start.sure.missing') },
    advice: (
      <div className="aside said">
        <p><strong>{t(`start.advice.${verdict.key}`)}</strong></p>
        <p>{why}</p>
        <label className="switch"><span>{t('start.sure')}</span><input type="checkbox" role="switch" checked={isSure} onChange={({ target }) => { setIsSure(target.checked); }} /></label>
      </div>
    ),
  };
}
