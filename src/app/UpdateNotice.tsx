import { useEffect, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { startServiceWorker } from './serviceWorker.ts';

/** An update never reloads by itself: it would throw away a form someone is filling in. */
export function UpdateNotice() {
  const { t } = useI18n();
  const [update, setUpdate] = useState<(() => void) | null>(null);

  useEffect(() => {
    // Without a service worker the app works the same, only not offline.
    startServiceWorker((ready) => { setUpdate(() => ready); }).catch(() => undefined);
  }, []);

  if (update === null) return null;
  return (
    <div className="notice" role="status">
      <p>{t('app.update')}</p>
      <button type="button" className="btn" onClick={update}>{t('app.update.go')}</button>
    </div>
  );
}
