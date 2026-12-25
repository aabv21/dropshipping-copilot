import { Link, useNavigate } from 'react-router';

import { review } from '../../supabase/functions/_shared/campaign/review.ts';
import type { Answers } from '../../supabase/functions/_shared/campaign/write.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { usePhoto } from '../market/usePhoto.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { AdView } from './AdView.tsx';
import { isOld, type ShownAd } from './useCampaign.ts';

interface Saving { saveAds: (ads: readonly ShownAd[]) => Promise<MessageKey | null> }

function AdCard({ ad, isOnly, page, channel, photo, saveAds }: Saving & { ad: ShownAd; isOnly: boolean; page: string; channel: Answers['channel']; photo: string | null }) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  const name = t(`camp.angle.${ad.angle}`);
  const flags = review(`${ad.title}\n${ad.text}`).length;
  const press = (label: MessageKey, change: Partial<ShownAd>, isQuiet = false) => (
    <button type="button" className={`btn ${isQuiet ? 'quiet' : ''}`} aria-label={t('guide.which', { do: t(label), step: name })} aria-disabled={busy} onClick={() => { void run(() => saveAds([{ ...ad, ...change }])); }}>{t(label)}</button>
  );
  return (
    <section className="card">
      <div className="said">
        <div className="row"><h2>{name}</h2>{!ad.used && <span className="chip"><Icon name="cross" />{t('camp.unused')}</span>}</div>
        <p className="muted">{t(`camp.angle.${ad.angle}.what`)}</p>
      </div>
      <AdView text={ad.text} title={ad.title} channel={channel} photo={photo} />
      {flags > 0 && <p className="tag"><Icon name="edit" />{t(flags === 1 ? 'camp.flags.one' : 'camp.flags.other', { n: flags })}</p>}
      {isOld(ad) && (
        <div className="aside said">
          <p>{t('camp.newer')}</p>
          <p><strong>{t('camp.newer.would')}</strong> <span lang="es">{ad.own.text}</span></p>
          <div className="actions">
            {press('camp.newer.use', { ...ad.own, written_by: 'app' })}
            {press('camp.newer.keep', { proposed: ad.own.proposed }, true)}
          </div>
        </div>
      )}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <Link className="btn" to={`${page}/${String(ad.number)}`} aria-label={t('guide.which', { do: t('camp.change'), step: name })}><Icon name="edit" />{t('camp.change')}</Link>
        {ad.used ? !isOnly && press('camp.drop', { used: false }, true) : press('camp.use', { used: true })}
      </div>
      {isOnly && <p className="muted small">{t('camp.only')}</p>}
    </section>
  );
}

/** The same product told in three ways, to see which one sells more. */
export function AdsStep({ ads, productId, channel, saveAds }: Saving & { ads: readonly ShownAd[]; productId: string; channel: Answers['channel'] }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { data: photo = null } = usePhoto(productId);
  const inUse = ads.filter(({ used }) => used).length;
  return (
    <>
      <p>{t('camp.three.what')}</p>
      <div className="pairs three">
        {ads.map((ad) => <AdCard key={ad.number} ad={ad} isOnly={ad.used && inUse === 1} page={`/radar/${productId}/ads`} channel={channel} photo={photo} saveAds={saveAds} />)}
      </div>
      <div className="actions"><button type="button" className="btn primary" onClick={() => { void navigate('?step=3'); }}>{t('step.next')}</button></div>
    </>
  );
}
