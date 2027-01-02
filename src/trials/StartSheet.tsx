import { useState } from 'react';

import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import type { Check } from '../market/useChecks.ts';
import type { Own } from '../market/useOwnFigures.ts';
import type { Profile } from '../profile/useProfile.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { mostOf, MostPerOrder, useSpend } from './Spend.tsx';
import { useSure } from './Sure.tsx';
import { useWriteTest } from './useTests.ts';

/** What may be lost and what to spend each day, for whoever already has the ads. */
export function StartSheet({ check, verdict, own, profile, onDone, onClose }: { check: Check; verdict: Verdict; own: Own; profile: Profile; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { start } = useWriteTest();
  // One per panel, so saving again after a lost answer can't start two.
  const [id] = useState(() => crypto.randomUUID());
  const { limit, daily, wrong, fields } = useSpend(profile);
  const { advice, unsure } = useSure(check, verdict);
  return (
    <Sheet title={t('start.go')} onClose={onClose}>
      <CheckForm problem={() => wrong() ?? unsure} save={() => start({ id, product_id: check.id, loss_limit: limit, daily, started_on: dayOf(new Date()) }, check, verdict)} onDone={onDone}
        buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('start.do')}</button>}>
        {(errorOf) => (
          <>
            {advice}
            {fields(errorOf)}
            <div className="aside said"><MostPerOrder most={mostOf(check, own)} limit={limit} numbers="?open=numbers" /></div>
            <p>{t('start.told')} <strong>{t('start.you')}</strong></p>
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
