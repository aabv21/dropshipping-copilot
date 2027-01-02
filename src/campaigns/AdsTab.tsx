import { useState } from 'react';
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router';

import { type AdNow, adviceOf } from '../../supabase/functions/_shared/campaign/compare.ts';
import { ENOUGH_PLACED } from '../../supabase/functions/_shared/outcome.ts';
import { dayAt } from '../../supabase/functions/_shared/days.ts';
import { dayName, dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { ADS_PAGES } from '../market/links.ts';
import { usePhoto } from '../market/usePhoto.ts';
import { formatNumber, pesos } from '../market/words.ts';
import { HERE, sayRead } from '../meta/parts.tsx';
import { useByMeta } from '../meta/useMeta.ts';
import { type Tested, useTested } from '../trials/useTested.ts';
import { sayGot, sayOrders } from '../trials/words.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { AdView } from './AdView.tsx';
import { CountSheet } from './CountSheet.tsx';
import { UntoldSheet } from './UntoldSheet.tsx';
import { type AdRow, type CampaignRow, useCampaigns, useWriteAds } from './useCampaign.ts';
import { usedAds } from './WhichAd.tsx';

type State = AdNow['state'];
const LOOK: Record<Exclude<State, 'unknown'>, { icon: IconName; tone: string; bar: string }> = {
  best: { icon: 'check', tone: 'pos', bar: 'best' }, good: { icon: 'check', tone: 'pos', bar: '' }, early: { icon: 'clock', tone: '', bar: '' }, ask: { icon: 'ask', tone: '', bar: '' },
  unwritten: { icon: 'ask', tone: '', bar: '' }, stop: { icon: 'cross', tone: 'neg', bar: 'off' }, stopped: { icon: 'cross', tone: '', bar: '' },
  again: { icon: 'cross', tone: '', bar: '' },
};
/** From the one that sells most to the one that no longer matters. */
const PLACE: readonly State[] = ['best', 'good', 'again', 'early', 'ask', 'unwritten', 'unknown', 'stop', 'stopped'];
const YOURS = ['went.yours.one', 'went.yours.two', 'went.yours.three'] as const;
/** Numbers of this many days ago say little of today. */
const OLD_DAYS = 2;

/** The day the person turned an ad off in Meta, or that it is still on. The app can't do either. */
function OnOff({ campaign, ad, name, label, on, look = '', onDone }: { campaign: CampaignRow; ad: AdRow; name: string; label: string; on: boolean; look?: 'quiet' | ''; onDone?: () => void }) {
  const { t } = useI18n();
  const write = useWriteAds();
  const { busy, error, run } = useTask<MessageKey>();
  return (
    <>
      <button type="button" className={`btn ${look}`} aria-disabled={busy} aria-label={`${label}: ${name}`} onClick={() => {
        void run(async () => {
          const failure = await write(campaign.id, [{ ...ad, stopped_on: on ? null : dayOf(new Date()) }]);
          if (failure === null) onDone?.();
          return failure;
        });
      }}>{label}</button>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}

/** Which ad works best and what to do today, first on the page. */
function Which({ tested, campaign, open }: { tested: Tested; campaign: CampaignRow; open: (panel: string) => string }) {
  const i18n = useI18n();
  const { t } = i18n;
  // The person has just said that one is off, so the focus goes to what is said now.
  const [moved, setMoved] = useState(0);
  const { test, most, health, figures: { spent, untold } } = tested;
  const ads = tested.ads ?? [];
  const isRunning = test.stopped_on === null;
  const name = ({ angle }: AdNow) => t(`camp.angle.${angle}`);
  const { stop, ask, again: paying, others, isOver } = adviceOf(isRunning ? ads : []);
  // One that is off may still be the only one that works.
  const best = ads.find(({ state }) => state === 'best') ?? paying.filter(({ orders }) => orders >= ENOUGH_PLACED).sort((a, b) => (a.each ?? 0) - (b.each ?? 0))[0];
  // Nothing goes on again in a test that has to stop.
  const again = health === 'limit' || health === 'bad' ? [] : paying;
  const rowOf = (number: number) => campaign.ads.find((ad) => ad.number === number);
  const turned = ({ number, angle }: AdNow, on: boolean) => {
    const ad = rowOf(number);
    return ad !== undefined && <OnOff campaign={campaign} ad={ad} label={t(on ? 'went.on.done' : 'went.off.done')} name={t(`camp.angle.${angle}`)} on={on} onDone={() => { setMoved(moved + 1); }} />;
  };

  const answer = (icon: IconName, word: string, tone = '') => <p className={`figure answer ${tone}`}><Icon name={icon} />{word}</p>;
  const said = () => {
    if (ads.every(({ state }) => state === 'unwritten' || state === 'stopped')) {
      return <>{answer('ask', t('went.unknown'))}<p>{t('went.unwritten.why')}</p><div className="actions"><Link className="btn primary" to={open('count')} preventScrollReset>{t('went.count.first')}</Link></div></>;
    }
    if (most === null) {
      return <>{answer('ask', t('went.unknown'))}<p>{t('went.numbers.why')}</p><div className="actions"><Link className="btn primary" to={`/radar/${test.product_id}/check?open=numbers`}>{t('money.fill')}</Link></div></>;
    }
    if (best !== undefined) return <>{answer('check', name(best), 'pos')}<p>{t('went.best.why', { cost: pesos(Math.round(best.each ?? 0), i18n), most: pesos(most, i18n) })}</p></>;
    if (!isRunning || isOver) return <>{answer('cross', t('went.none'))}<p>{t('went.none.why')}</p></>;
    return <>{answer('clock', t('test.early'))}<p>{t(most === 0 ? 'went.why.never' : 'went.early.why', { most: pesos(most, i18n) })}</p></>;
  };
  return (
    <section className="card bleed c5">
      <h2 key={moved} ref={moved > 0 ? focusHere : undefined} tabIndex={-1}>{t('went.which')}</h2>
      {said()}
      {isOver ? (
        <div className="aside said">
          <h3>{t('went.over')}</h3>
          <p>{t('went.over.why')} {t('test.bad.save', { left: pesos(Math.max(0, test.loss_limit - spent), i18n) })}</p>
          <div className="actions"><Link className="btn primary" to={`/radar/${test.product_id}?open=stop`}>{t('test.stop')}</Link></div>
        </div>
      ) : (
        <>
          {/* What isn't known goes before any advice: it may change it. */}
          {ask.map((ad) => (
            <div key={ad.number} className="aside said">
              <h3>{t('went.ask', { ad: name(ad) })}</h3>
              <p>{sayGot(ad, i18n)} {t(untold.length === 1 ? 'went.ask.one' : 'went.ask.other', { n: untold.length })}</p>
              <div className="actions"><Link className="btn primary" to={open('untold')} preventScrollReset>{t('went.ask.tell')}</Link>{turned(ad, false)}</div>
            </div>
          ))}
          {stop.map((ad) => (
            <div key={ad.number} className="aside said">
              <h3>{t('went.off', { ad: name(ad) })}</h3>
              <p>{sayGot(ad, i18n)}{others > 0 && ` ${t(others === 1 ? 'went.off.rest.one' : 'went.off.rest.other')}`}</p>
              <div className="actions"><OutLink to={ADS_PAGES.meta} look="primary">{t('went.off.meta')}</OutLink>{turned(ad, false)}</div>
            </div>
          ))}
          {again.map((ad) => (
            <div key={ad.number} className="aside said">
              <h3>{t('went.again', { ad: name(ad) })}</h3>
              <p>{sayGot(ad, i18n)} {t('went.again.why')}</p>
              <div className="actions"><OutLink to={ADS_PAGES.meta} look="primary">{t('went.again.meta')}</OutLink>{turned(ad, true)}</div>
            </div>
          ))}
          {stop.length + again.length > 0 && <p className="muted small">{t('camp.tiktok.panel')}</p>}
        </>
      )}
    </section>
  );
}

/** One ad: what it took of the money, and what it brought. */
function Went({ ad, widest, tested: { test, most }, campaign }: { ad: AdNow; widest: number; tested: Tested; campaign: CampaignRow }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { number, angle, spent, contacts, orders, each, state } = ad;
  const row = campaign.ads.find((one) => one.number === number);
  const isRunning = test.stopped_on === null;
  const look = state === 'unknown' || (!isRunning && state !== 'best' && state !== 'good' && state !== 'unwritten') ? null : LOOK[state];
  const people = campaign.channel === 'shop' ? 'clicks' : 'chats';
  const said = { spent: pesos(spent, i18n), n: formatNumber(contacts, i18n), orders: sayOrders(orders, i18n) };
  const why = (): string | null => {
    if (state === 'stopped' || state === 'again') return row?.stopped_on == null ? null : t('went.why.stopped', { day: dayName(row.stopped_on, locale) });
    if (state === 'unwritten' || state === 'best') return t(`went.why.${state}`);
    if (!isRunning || state === 'unknown' || most === null) return null;
    if (state === 'early') return t(orders > 0 && spent <= most * orders ? 'went.why.few' : 'went.why.early');
    if (state !== 'stop') return t(`went.why.${state}`);
    if (most === 0) return t('went.why.never');
    const due = Math.floor(spent / most);
    return due > orders ? t('went.why.stop', { n: due }) : t('went.why.dear');
  };
  return (
    <li>
      <div className={`adline ${look?.bar ?? ''}`}>
        <div className="row">
          <h3>{t(`camp.angle.${angle}`)}</h3>
          {look !== null && state !== 'unknown' && <span className={`chip ${look.tone}`}><Icon name={look.icon} />{t(`went.is.${state}`)}</span>}
        </div>
        {state !== 'unwritten' && (
          <>
            <div className="bar" aria-hidden="true">{spent > 0 && <span style={{ width: `${String((spent / widest) * 100)}%` }} />}</div>
            <p>{t(row?.contacts == null ? 'went.said' : contacts === 1 ? `went.said.${people}.one` : `went.said.${people}`, said)}</p>
            {each !== null && <p>{t('went.each', { cost: pesos(Math.round(each), i18n) })}</p>}
          </>
        )}
        {why() !== null && <p className="muted small">{why()}</p>}
        {(state === 'stopped' || state === 'again') && row !== undefined && <div className="actions"><OnOff campaign={campaign} ad={row} label={t('went.on.again')} name={t(`camp.angle.${angle}`)} on look="quiet" /></div>}
      </div>
    </li>
  );
}

function TextsSheet({ campaign, onClose }: { campaign: CampaignRow; onClose: () => void }) {
  const { t } = useI18n();
  const { data: photo = null } = usePhoto(campaign.product_id);
  return (
    <Sheet title={t('went.texts')} onClose={onClose}>
      {usedAds(campaign).map(({ number, angle, text, title }) => (
        <section key={number} className="said">
          <h3>{number}. {t(`camp.angle.${angle}`)}</h3>
          <AdView text={text} title={title} channel={campaign.channel ?? 'whatsapp'} photo={photo} />
        </section>
      ))}
    </Sheet>
  );
}

/** The ads of a test: which one sells, which one to turn off, and where their numbers come from. */
export function AdsTab({ id }: { id: string }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { tested: all, query } = useTested();
  const { data: campaigns } = useCampaigns();
  const tested = all?.find(({ test }) => test.id === id);
  const campaign = campaigns?.find((one) => one.id === id);
  const by = useByMeta(tested?.test.product_id ?? '');
  if (tested === undefined) return <DataNotice query={query} />;
  const { ads, test, figures: { untold } } = tested;
  if (ads === null || campaign === undefined) return <Navigate to={`/radar/${test.product_id}`} replace />;

  const others = params.has('test') ? `?test=${id}` : '';
  const open = (panel: string) => `?${params.has('test') ? `test=${id}&` : ''}open=${panel}`;
  const close = () => { void navigate(`/radar/${test.product_id}/results${others}`, { replace: true, preventScrollReset: true }); };
  const widest = Math.max(...ads.map(({ spent }) => spent), 1);
  // Up to the day that all of those still on have in common.
  const [counted] = campaign.ads.flatMap(({ used, stopped_on, counted_on }) => (used && (stopped_on === null || test.stopped_on !== null) ? counted_on ?? [] : [])).sort();
  const isOld = test.stopped_on === null && counted !== undefined && counted <= moveDay(dayOf(new Date()), -OLD_DAYS);
  // Meta says it by itself, if these are the numbers of its last reading.
  const readOn = by === null ? '' : dayAt(by.meta.read_at ?? '', by.meta.timezone);
  const isByMeta = by?.hasEach === true && counted === (test.stopped_on !== null && test.stopped_on < readOn ? test.stopped_on : readOn);
  const panel = params.get('open');
  return (
    <>
      <DataNotice query={query} />
      <Which tested={tested} campaign={campaign} open={open} />
      <section className="card c7">
        <div className="row">
          <h2>{t(YOURS[ads.length - 1] ?? 'went.yours.three')}</h2>
          {isByMeta ? <span className="muted small">{t('went.meta')} {sayRead(by.meta, i18n)}</span> : counted !== undefined && !isOld && <span className="muted small">{t('went.until', { day: dayName(counted, locale) })}</span>}
        </div>
        {isOld && !isByMeta && <p>{t('went.old', { day: dayName(counted, locale) })}</p>}
        <ul className="list">
          {ads.toSorted((a, b) => PLACE.indexOf(a.state) - PLACE.indexOf(b.state) || b.spent - a.spent).map((ad) => <Went key={ad.number} ad={ad} widest={widest} tested={tested} campaign={campaign} />)}
        </ul>
        {untold.length > 0 && (
          <div className="aside row"><p>{t(untold.length === 1 ? 'went.untold.one' : 'went.untold.other', { n: untold.length })}</p><Link className="btn quiet" to={open('untold')} preventScrollReset>{t('went.untold.tell')}</Link></div>
        )}
        <div className="actions">
          {isByMeta ? <Link className="btn" to={HERE}>{t('meta.title')}</Link> : <Link className="btn primary" to={open('count')} preventScrollReset>{t('went.count')}</Link>}
          <Link className="btn quiet" to={open('texts')} preventScrollReset>{t('went.texts')}</Link>
        </div>
      </section>
      {panel === 'count' && <CountSheet tested={tested} campaign={campaign} onClose={close} />}
      {panel === 'untold' && <UntoldSheet tested={tested} campaign={campaign} onClose={close} />}
      {panel === 'texts' && <TextsSheet campaign={campaign} onClose={close} />}
    </>
  );
}
