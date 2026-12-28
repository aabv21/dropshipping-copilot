import { type ReactNode, useId } from 'react';

import { useI18n } from '../i18n/index.ts';
import type { AdRow, CampaignRow } from './useCampaign.ts';

/** The ads that came out, as they are called on every screen: "2. Seeing it work". */
export const usedAds = ({ ads }: Pick<CampaignRow, 'ads'>) => ads.filter(({ used }) => used).sort((a, b) => a.number - b.number);

/** Where a chat says which ad it came from. A shop says it nowhere the person can see. */
export function AdHint({ campaign }: { campaign: CampaignRow }) {
  const { t } = useI18n();
  return campaign.channel === 'whatsapp' && <p className="muted small">{t('order.ad.how', { n: usedAds(campaign)[0]?.number ?? 1 })}</p>;
}

/** Which ad an order came from. Not knowing is an answer. */
export function WhichAd({ question, campaign, chosen, onPick, children }: { question: string; campaign: CampaignRow; chosen: AdRow['number'] | null; onPick: (number: AdRow['number'] | null) => void; children?: ReactNode }) {
  const { t } = useI18n();
  const name = useId();
  return (
    <fieldset>
      <legend>{question}</legend>
      <div className="pick">
        {usedAds(campaign).map(({ number, angle }) => <label key={number}><input type="radio" name={name} checked={chosen === number} onChange={() => { onPick(number); }} />{number}. {t(`camp.angle.${angle}`)}</label>)}
        <label><input type="radio" name={name} checked={chosen === null} onChange={() => { onPick(null); }} />{t('order.ad.none')}</label>
      </div>
      {children}
    </fieldset>
  );
}
