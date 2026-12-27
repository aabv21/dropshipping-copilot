import { useState } from 'react';

import { useI18n } from '../i18n/index.ts';

/** A button that asks before losing something. */
export function Losing({ what, label, yes, busy = false, onYes }: { what: string; label?: string; yes: string; busy?: boolean; onYes: () => void }) {
  const { t } = useI18n();
  /** Null until it is pressed: only whoever comes back from the question gets the focus. */
  const [asking, setAsking] = useState<boolean | null>(null);
  // Its key keeps it from being the same button as the one that says yes, which would not take the focus.
  if (asking !== true) return <button key="ask" type="button" className="btn quiet" autoFocus={asking === false} aria-label={label} onClick={() => { setAsking(true); }}>{what}</button>;
  return (
    <>
      <button type="button" className="btn danger" aria-disabled={busy} onClick={onYes}>{yes}</button>
      <button type="button" className="btn" autoFocus onClick={() => { setAsking(false); }}>{t('entry.cancel.no')}</button>
    </>
  );
}
