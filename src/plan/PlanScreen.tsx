import { useState } from 'react';
import { Link } from 'react-router';

import { usePremium } from '../account/usePremium.ts';
import { useAssistantStatus } from '../ask/useAssistant.ts';
import { useI18n } from '../i18n/index.ts';
import { type SaveError, useProfile, useSaveProfile } from '../profile/useProfile.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';

const ADDS = ['reports', 'shop', 'meta', 'picks', 'photos', 'assistant', 'ads'] as const;
const READY = new Set<string>(['reports', 'shop', 'meta']);
/** What only exists while the assistant is on. */
const OF_ASSISTANT = new Set<string>(['photos', 'assistant', 'ads']);

/** Nobody is charged yet: it only writes down who wants to know when they can have it. */
function Interest({ since }: { since: string | null }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  const { busy, error, run } = useTask<SaveError>();
  const [moved, setMoved] = useState(false);
  const change = (at: string | null) => { setMoved(true); void run(() => save({ premium_interest_at: at })); };
  return (
    <>
      <p ref={moved && since !== null ? focusHere : undefined} tabIndex={-1} key={String(since)}>{t(since === null ? 'plan.unpaid' : 'plan.noted')}</p>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {since === null
          ? <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { change(new Date().toISOString()); }}><Icon name="star" />{t('plan.want')}</button>
          : <button type="button" className="btn" aria-disabled={busy} onClick={() => { change(null); }}>{t('plan.unwant')}</button>}
      </div>
    </>
  );
}

export function PlanScreen() {
  const { t } = useI18n();
  const profile = useProfile();
  const premium = usePremium();
  const hasAssistant = useAssistantStatus().data?.is_on === true;
  return (
    <>
      <nav aria-label={t('nav.more')}><Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link></nav>
      <h1>{t('plan.title')}</h1>
      <DataNotice query={premium.data === undefined ? premium : profile} />
      {premium.data !== undefined && (
        <section className="card bleed c5">
          <h2>{t('plan.today')}</h2>
          <p className="figure answer">{t(premium.data ? 'plan.premium' : 'plan.free')}</p>
          <p>{t(premium.data ? 'plan.premium.has' : 'plan.free.has')}</p>
        </section>
      )}
      <section className="card c7">
        <div className="top"><h2>{t('plan.adds')}</h2>{premium.data === false && <span className="chip">{t('plan.coming')}</span>}</div>
        <table className="parts plans">
          <thead><tr><td /><th scope="col">{t('plan.free')}</th><th scope="col">{t('plan.premium')}</th></tr></thead>
          <tbody>
            {ADDS.map((what) => (
              <tr key={what}>
                <th scope="row">{t(`plan.${what}`)}{!READY.has(what) && !(OF_ASSISTANT.has(what) && hasAssistant) && <span className="muted small"> {t('plan.soon')}</span>}</th>
                <td data-plan={t('plan.free')}>{t(`plan.${what}.free`)}</td>
                <td data-plan={t('plan.premium')}>{t(`plan.${what}.premium`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {premium.data === false && profile.data !== undefined && <Interest since={profile.data.premium_interest_at} />}
      </section>
    </>
  );
}
