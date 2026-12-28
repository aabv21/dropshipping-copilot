import { useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { NO_PUSH_KEY } from '../lib/offlineCache.ts';
import { type PushState, usePush } from './push.ts';
import { ThisDevice } from './ThisDevice.tsx';

/** Whether to offer the notices of the phone, once: who says no, or already has them, finds them in the choices. */
export function useOffer(): { state: PushState; later: () => void } | null {
  const state = usePush();
  // What it was on arriving: turning them on must not take the card away with its answer in it.
  const [first, setFirst] = useState<PushState>();
  const [isLater, setIsLater] = useState(() => localStorage.getItem(NO_PUSH_KEY) !== null);
  if (first === undefined && state !== undefined) setFirst(state);
  if (isLater || state == null || first === undefined || first === 'on') return null;
  return { state, later: () => { localStorage.setItem(NO_PUSH_KEY, '1'); setIsLater(true); } };
}

export function PushCard({ state, later }: { state: PushState; later: () => void }) {
  const { t } = useI18n();
  return (
    <section className="card c5">
      <h2>{t('push.title')}</h2>
      <p>{t('push.how')}</p>
      <div className="lock">
        <p className="row"><strong translate="no">Dropshipping Copilot</strong><span className="muted small">{t('push.now')}</span></p>
        <p><strong>{t('push.example')}</strong></p>
        <p>{t('push.example.text')}</p>
      </div>
      <p className="muted small">{t('push.plain')}</p>
      <ThisDevice state={state} onLater={later} />
    </section>
  );
}
