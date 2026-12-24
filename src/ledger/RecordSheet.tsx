import { useNavigate } from 'react-router';

import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import { useI18n } from '../i18n/index.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { EntryForm } from './EntryForm.tsx';
import { address } from './place.ts';

/** The panel that records anything. Afterwards the person is where what they recorded is. */
export function RecordSheet({ type, onClose }: { type?: EntryType; onClose: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const showDay = (day: string) => { void navigate(address('/ledger', { month: day.slice(0, 7) }), { replace: true, preventScrollReset: true }); };
  return (
    <Sheet title={t('form.title')} onClose={onClose}>
      <EntryForm start={type === undefined ? {} : { type }} onSaved={showDay}
        onSold={(arrived) => {
          if (arrived !== null) showDay(arrived);
          else void navigate(address('/ledger/orders'), { replace: true, preventScrollReset: true });
        }} />
    </Sheet>
  );
}
