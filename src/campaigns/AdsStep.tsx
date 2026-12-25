import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { bestAngle } from '../../supabase/functions/_shared/campaign/learned.ts';
import type { Answers } from '../../supabase/functions/_shared/campaign/write.ts';
import { useAssistantStatus } from '../ask/useAssistant.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { type Check, useChecks } from '../market/useChecks.ts';
import { usePhoto } from '../market/usePhoto.ts';
import { pageOf, useTested } from '../trials/useTested.ts';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { AdNotes } from './AdNotes.tsx';
import { AdView } from './AdView.tsx';
import { Drafts } from './Drafts.tsx';
import { DraftSheet } from './DraftSheet.tsx';
import { isOld, type ShownAd } from './useCampaign.ts';
import { useDrafts } from './useDrafts.ts';

interface Saving { saveAds: (ads: readonly ShownAd[]) => Promise<MessageKey | null> }

function AdCard({ ad, isOnly, page, price, channel, photo, saveAds }: Saving & { ad: ShownAd; isOnly: boolean; page: string; price: number | null; channel: Answers['channel']; photo: string | null }) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  const name = t(`camp.angle.${ad.angle}`);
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
      <AdNotes ad={ad} price={price} />
      {isOld(ad) && (
        <div className="aside said">
          <p>{t('camp.newer')} {t(ad.written_by === 'assistant' ? 'camp.newer.assistant' : 'camp.newer.person')}</p>
          <p><strong>{t('camp.newer.would')}</strong> <span lang="es">{ad.own.text}</span></p>
          <div className="actions">
            {press('camp.newer.use', { ...ad.own, written_by: 'app' })}
            {press(ad.written_by === 'assistant' ? 'camp.newer.leave' : 'camp.newer.keep', { proposed: ad.own.proposed }, true)}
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

/** The ad that worked best in the finished tests of a category, and those tests. */
function useBest(niche: Check['niche']) {
  const { tested, query } = useTested();
  const { data: checks = [] } = useChecks();
  const finished = tested?.flatMap(({ test, name, ads }) => {
    const about = checks.find(({ id }) => id === test.product_id);
    // One ad alone didn't win over anything.
    return about === undefined || test.stopped_on === null || ads === null || ads.length < 2 ? []
      : [{ niche: about.niche, best: ads.find(({ state }) => state === 'best')?.angle ?? null, name, page: pageOf(test, 'results') }];
  }) ?? [];
  const best = bestAngle(finished, niche);
  return { isReading: tested === undefined && query.isLoading, best: best && { ...best, tests: finished.filter((one) => one.niche === niche && one.best === best.angle) } };
}

/** How the last time the assistant was asked is going, when it brought nothing. */
function Asked({ last, onRetry }: { last: NonNullable<ReturnType<typeof useDrafts>['last']>; onRetry: () => void }) {
  const { t } = useI18n();
  const { isWriting, reply } = last;
  if (isWriting) return <section className="card bleed" key="writing"><h2 ref={focusHere} tabIndex={-1}>{t('camp.ai.writing')}</h2><p>{t('camp.ai.writing.what')}</p></section>;
  if (reply === undefined || reply.kind === 'drafts') return null;
  const why = reply.kind === 'refused' ? 'refused' : reply.why;
  return (
    <section className="card bleed" key="no">
      <h2 ref={focusHere} tabIndex={-1}>{t('camp.ai.no')}</h2>
      <p>{why === 'month' || why === 'today' ? t('camp.ai.no.limit') : why === 'cap' || why === 'off' || why === 'lost' ? t(`talk.no.${why}`) : t(`camp.ai.no.${why}`)}</p>
      <p>{t('camp.ai.still')}</p>
      {(why === 'failed' || why === 'lost' || why === 'offline') && <div className="actions"><button type="button" className="btn" onClick={onRetry}>{t('talk.retry')}</button></div>}
    </section>
  );
}

/** The same product told in three ways, to see which one sells more. */
export function AdsStep({ campaign, ads, check, channel, saveAds }: Saving & { campaign: string; ads: readonly ShownAd[]; check: Check; channel: Answers['channel'] }) {
  const { id: productId, niche, costs: { price } } = check;
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: status } = useAssistantStatus();
  const { drafts, keep, last, ask } = useDrafts(campaign);
  /** Whether it was seen writing here, and what was decided about what it wrote. */
  const [wasWriting, setWasWriting] = useState(false);
  const [decided, setDecided] = useState<MessageKey>();
  const { data: photo = null } = usePhoto(productId);
  const { isReading, best } = useBest(niche);
  const inUse = ads.filter(({ used }) => used).length;
  // Nothing may move once it is on the page.
  if (isReading) return null;
  const inOrder = [...ads].sort((a, b) => Number(b.angle === best?.angle) - Number(a.angle === best?.angle));
  const send = (asked: Parameters<typeof ask>[0]['asked']) => {
    setDecided(undefined);
    ask({ asked, ads });
  };
  if (last?.isWriting === true && !wasWriting) setWasWriting(true);
  if (drafts !== null) return <Drafts drafts={drafts} ads={inOrder} check={check} channel={channel} photo={photo} isNew={wasWriting} keep={keep} saveAds={saveAds} onDone={setDecided} />;
  const canAsk = status?.is_on === true && last?.isWriting !== true;
  return (
    <>
      <p>{t('camp.three.what')}</p>
      {decided !== undefined && <p ref={focusHere} tabIndex={-1}>{t(decided)}</p>}
      {last !== undefined && <Asked last={last} onRetry={() => { if (last.asked !== undefined) send(last.asked); }} />}
      {best !== null && (
        <section className="card bleed">
          <h2>{t('camp.best', { ad: t(`camp.angle.${best.angle}`) })}</h2>
          <p>{t('camp.best.why', { niche: t(`niche.${niche}`), n: best.won, total: best.of })}</p>
          <details>
            <summary>{t('camp.best.see')}</summary>
            <ul className="list">{best.tests.map(({ name, page }) => <li key={page}><Link to={page}>{name}</Link></li>)}</ul>
          </details>
        </section>
      )}
      <div className="pairs three">
        {inOrder.map((ad) => <AdCard key={ad.number} ad={ad} isOnly={ad.used && inUse === 1} page={`/radar/${productId}/ads`} price={price} channel={channel} photo={photo} saveAds={saveAds} />)}
      </div>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => { void navigate('?step=3'); }}>{t('step.next')}</button>
        {canAsk && <Link className="btn" to="?step=2&open=write" preventScrollReset>{t('camp.ai')}</Link>}
      </div>
      {canAsk && params.get('open') === 'write' && (
        <DraftSheet status={status} onAsk={(asked) => {
          send({ campaign, ...asked });
          void navigate('?step=2', { replace: true, preventScrollReset: true });
        }} />
      )}
    </>
  );
}
