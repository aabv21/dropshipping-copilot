import { useState } from 'react';

import { useI18n } from '../i18n/index.ts';

/** A button that asks before losing something. */
export function Losing({ what, label, yes, busy = false, onYes }: { what: string; label?: string; yes: string; busy?: boolean; onYes: () => void }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="btn quiet" aria-label={label} onClick={() => { setAsking(true); }}>{what}</button>;
  return (
    <>
      <button type="button" className="btn danger" aria-disabled={busy} onClick={onYes}>{yes}</button>
      <button type="button" className="btn" autoFocus onClick={() => { setAsking(false); }}>{t('entry.cancel.no')}</button>
    </>
  );
}
