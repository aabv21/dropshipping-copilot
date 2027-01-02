import { type SyntheticEvent, useState } from 'react';
import { useNavigate } from 'react-router';

import { stopAdAt } from '../../supabase/functions/_shared/campaign/compare.ts';
import { stopTestAt } from '../../supabase/functions/_shared/outcome.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import type { Problem } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import type { Profile } from '../profile/useProfile.ts';
import { MostPerOrder, useSpend } from '../trials/Spend.tsx';
import type { CampaignChange, CampaignRow } from './useCampaign.ts';
import { useLeaving } from './useLeaving.ts';

/** How much the test may spend, and when to stop it: said before it begins, with the same rules that will look at it. */
export function SpendStep({ campaign, most, ads, profile, next, save }: { campaign: CampaignRow; most: number | null; ads: number; profile: Profile; next: string; save: (change: CampaignChange) => Promise<MessageKey | null> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const { loss_limit, daily: savedDaily, product_id } = campaign;
  const { limit, daily, wrong, fields } = useSpend(profile, loss_limit === null || savedDaily === null ? null : { limit: loss_limit, daily: savedDaily });
  const [problem, setProblem] = useState<Problem>(null);
  const { busy, error } = useLeaving(wrong() === null && (limit !== loss_limit || daily !== savedDaily), () => save({ loss_limit: limit, daily }));

  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = wrong();
    setProblem(found);
    // Going on is leaving too: that is what saves it.
    if (found === null) void navigate(next);
    else (event.currentTarget.elements.namedItem(found.field ?? '') as HTMLElement).focus();
  };
  const amount = (minor: number) => ({ amount: pesos(Math.round(minor), i18n) });
  /** One that asks for more than the limit never comes: the limit is first. */
  const before = (minor: number) => most !== null && most > 0 && (limit === 0 || minor < limit);
  const rule = (title: string, what: string) => <li><h3>{title}</h3><p>{what}</p></li>;
  return (
    <>
      <form className="card bleed c5 form" noValidate onSubmit={submit}>
        {fields((field) => (problem?.field === field ? problem.text : null))}
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t('step.next')}</button></div>
      </form>
      <section className="card c7">
        <div className="said"><MostPerOrder most={most} limit={limit} numbers={`/radar/${product_id}/check?open=numbers`} /></div>
        <h2>{t('camp.stop')}</h2>
        <ol className="steps">
          {most === 0 && limit > 0 && rule(t('camp.stop.none', amount(stopTestAt({ most, limit }))), t('camp.stop.none.what'))}
          {most !== null && before(stopTestAt({ most, limit })) && rule(t('camp.stop.test', amount(stopTestAt({ most, limit }))), t('camp.stop.test.what'))}
          {most !== null && ads > 1 && before(stopAdAt({ most, limit }, ads)) && rule(t('camp.stop.ad', amount(stopAdAt({ most, limit }, ads))), t('camp.stop.ad.what'))}
          {limit > 0 && rule(t('camp.stop.limit', amount(limit)), t('camp.stop.limit.what'))}
        </ol>
        <p>{t('camp.stop.told')}</p>
      </section>
    </>
  );
}
