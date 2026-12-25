import { useState } from 'react';

import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { useWhy } from '../market/Answer.tsx';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { stepsOf } from '../market/steps.ts';
import type { Check } from '../market/useChecks.ts';
import type { Own } from '../market/useOwnFigures.ts';
import type { Profile } from '../profile/useProfile.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { mostOf, MostPerOrder, useSpend } from './Spend.tsx';
import { useWriteTest } from './useTests.ts';

/** What may be lost and what to spend each day. When the app doesn't advise the test, it says why and asks to be sure. */
export function StartSheet({ check, verdict, own, profile, onDone, onClose }: { check: Check; verdict: Verdict; own: Own; profile: Profile; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { start } = useWriteTest();
  // One per panel, so saving again after a lost answer can't start two.
  const [id] = useState(() => crypto.randomUUID());
  const { limit, daily, wrong, fields } = useSpend(profile);
  const [isSure, setIsSure] = useState(false);
  const why = useWhy(check, verdict, stepsOf(check, dayOf(new Date())));

  const problem = (): Problem => wrong() ?? (verdict.key === 'test' || isSure ? null : { text: t('start.sure.missing') });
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
            {fields(errorOf)}
            <div className="aside said"><MostPerOrder most={mostOf(check, own)} numbers="?open=numbers" /></div>
            <p>{t('start.told')} <strong>{t('start.you')}</strong></p>
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
