import { useState } from 'react';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { type PushState, useChangePush } from './push.ts';

/** Turning the notices on and off in this device, or what stops it. `onLater` is for where they are offered: saying no is an answer. */
export function ThisDevice({ state, onLater }: { state: PushState; onLater?: () => void }) {
  const { t } = useI18n();
  const { start, stop } = useChangePush();
  const { busy, error, run } = useTask<MessageKey>();
  const [moved, setMoved] = useState(false);
  const press = (change: () => Promise<MessageKey | null>) => { setMoved(true); void run(change); };
  return (
    <>
      {state === 'on' && <p ref={moved ? focusHere : undefined} tabIndex={-1}>{t('push.on')}</p>}
      {state === 'blocked' && <p ref={moved ? focusHere : undefined} tabIndex={-1}>{t('push.blocked')}</p>}
      {state === 'install' && <p>{t('push.install')}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {state === 'off' && <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { press(start); }}><Icon name="bell" />{t('push.start')}</button>}
        {state === 'on' && <button type="button" className="btn" aria-disabled={busy} onClick={() => { press(stop); }}>{t('push.stop')}</button>}
        {state !== 'on' && onLater !== undefined && <button type="button" className="btn quiet" onClick={onLater}>{t('push.later')}</button>}
      </div>
    </>
  );
}
