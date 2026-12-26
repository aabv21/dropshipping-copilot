import type { ReactNode } from 'react';
import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { dayAt } from '../../supabase/functions/_shared/days.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { usePremium } from '../account/usePremium.ts';
import { dayName } from '../i18n/dates.ts';
import { type I18n, type MessageKey, useI18n } from '../i18n/index.ts';
import { ADS_PAGES } from '../market/links.ts';
import { formatNumber } from '../market/words.ts';
import { useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { useTask } from '../ui/useTask.ts';
import { Apart } from './Apart.tsx';
import { CloseSheet } from './CloseSheet.tsx';
import { Alone, Can, FILE, HERE, sayNo, sayRead, stepTo, WithFile } from './parts.tsx';
import { PlaceForm } from './PlaceForm.tsx';
import { adsWith, endsSoon, isQuiet, type MetaAd, type MetaDayRow, type MetaRow, shownSince, sumOf, useMeta, useMetaAds, useMetaDays, useWriteMeta } from './useMeta.ts';

const CLOSE = '?open=close';
/** An account may have many ads from before the app. The rest of them is one touch away. */
const FIRST = 6;

const money = ({ minor, currency }: Pick<MetaAd, 'minor' | 'currency'>, { locale }: I18n) => formatMoney({ minor, currency }, locale);
const placeOf = ({ meta_ad: ad }: MetaAd) => `?ad=${ad}`;

/** Without Premium the file does the same, and only who brings it changes. */
function Free({ meta }: { meta: MetaRow | null }) {
  const { t } = useI18n();
  return (
    <>
      <section className="card bleed c7"><h2>{t('meta.free')}</h2><p className="lead">{t('meta.free.what')}</p><p>{t('meta.free.how')}</p><div className="actions"><Link className="btn primary" to={FILE}>{t('import.title')}</Link></div></section>
      <Can />
      <Alone>
        <p>{t(meta === null ? 'meta.free.alone' : 'meta.free.ended')}</p>
        <div className="actions"><Link className="btn" to="/more/plan">{t('shop.free.plan')}</Link>{meta !== null && <Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link>}</div>
      </Alone>
    </>
  );
}

function Ways() {
  const { t } = useI18n();
  return (
    <>
      <Alone look="bleed c7">
        <p className="lead">{t('meta.alone.what')}</p>
        <p>{t('meta.alone.how')}</p>
        <div className="actions"><Link className="btn primary" to={stepTo(1)}>{t('meta.connect')}</Link></div>
      </Alone>
      <Can />
      <WithFile />
    </>
  );
}

function Unfinished() {
  const { t } = useI18n();
  return (
    <>
      <section className="card bleed c7">
        <h2>{t('meta.unfinished')}</h2>
        <p>{t('meta.unfinished.what')}</p>
        <div className="actions"><Link className="btn primary" to={stepTo(3)}>{t('meta.unfinished.go')}</Link><Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link></div>
      </section>
      <Can />
      <WithFile />
    </>
  );
}

/** What keeps Meta from telling more, now or soon. */
function Trouble({ meta }: { meta: MetaRow }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const card = (title: string, what: string, actions: ReactNode) => <section className="card bleed"><h2>{title}</h2><p>{what}</p>{actions !== null && <div className="actions">{actions}</div>}</section>;
  const newKey = <><Link className="btn primary" to={stepTo(2)}>{t('meta.key.other')}</Link><Link className="btn quiet" to={stepTo(1)}>{t('meta.key.how')}</Link></>;
  const { trouble, key_ends_on: ends, read_at: at, timezone } = meta;
  if (trouble === 'key') return card(t('meta.trouble.key'), at === null ? t('meta.trouble.key.never') : t('meta.trouble.key.what', { day: dayName(dayAt(at, timezone), locale) }), newKey);
  return (
    <>
      {trouble === 'account' && card(t('meta.trouble.account'), t('meta.trouble.account.what'), <OutLink to={ADS_PAGES.meta} look="primary">{t('meta.open')}</OutLink>)}
      {at !== null && isQuiet(meta) && card(t('meta.quiet'), t('meta.quiet.what', { day: dayName(dayAt(at, timezone), locale) }), null)}
      {ends !== null && endsSoon(meta) && card(ends === dayAt(new Date(), timezone) ? t('meta.ends.today') : t('meta.ends.soon', { day: dayName(ends, locale) }), t('meta.ends.what'), newKey)}
    </>
  );
}

/** `waits` are the ads that count for nothing yet. */
function Today({ meta, days, waits }: { meta: MetaRow; days: readonly MetaDayRow[]; waits: ReadonlySet<string> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { ask } = useWriteMeta();
  const { busy, error, run } = useTask<string>();
  const [said, setSaid] = useState<MessageKey | null>(null);
  const today = dayAt(new Date(), meta.timezone);
  // Read on another day, it says nothing of this one.
  const isKnown = meta.read_at !== null && dayAt(meta.read_at, meta.timezone) === today;
  const taken = days.filter(({ day }) => day === today);
  const waiting = sumOf(taken.filter(({ meta_ad: ad }) => waits.has(ad)));
  const bring = () => run(async () => {
    setSaid(null);
    const reply = await ask({ do: 'read' });
    // That there is nothing newer isn't a failure.
    if (reply.kind === 'no' && reply.why !== 'wait') return sayNo(reply, i18n);
    setSaid(reply.kind === 'no' ? 'meta.no.soon' : 'meta.read.done');
    return null;
  });
  return (
    <section className="card bleed">
      <div className="top"><h2>{t('meta.today')}</h2>{meta.trouble === null && !isQuiet(meta) && <span className="chip pos"><Icon name="check" />{t('shop.connected')}</span>}</div>
      {isKnown ? <p className="figure num">{money(sumOf(taken), i18n)}</p> : <p className="lead">{t('went.unknown')}</p>}
      <p>{sayRead(meta, i18n) ?? t('meta.read.none')}</p>
      {isKnown && waiting.minor > 0 && <p>{t('meta.today.waits', { amount: money(waiting, i18n) })}</p>}
      {meta.trouble !== 'key' && <p className="muted small">{t('meta.today.when')}</p>}
      {/* That the key stopped is already said above. */}
      {error !== null && <p className={meta.trouble === 'key' ? 'hidden' : 'neg'} role="alert">{error}</p>}
      {meta.trouble !== 'key' && (
        <div className="actions">
          <button type="button" className="btn" aria-disabled={busy} onClick={() => { void bring(); }}>{t('meta.read.now')}</button>
          <p className="small" role="status">{busy ? t('meta.asking') : said !== null && t(said)}</p>
        </div>
      )}
    </section>
  );
}

function AccountCard({ meta: { account_name: name, timezone, key_ends_on: ends } }: { meta: MetaRow }) {
  const { locale, t } = useI18n();
  return (
    <section className="card side">
      <h2>{t('meta.yours')}</h2>
      <table className="parts">
        <tbody>
          <tr><th scope="row">{t('meta.yours.account')}</th><td className="long">{name}</td></tr>
          <tr><th scope="row">{t('shop.key')}</th><td>{ends === null ? t('meta.ends.never') : t('meta.ends.on', { day: dayName(ends, locale) })}</td></tr>
        </tbody>
      </table>
      {timezone !== 'America/Bogota' && <p className="muted small">{t('meta.yours.zone', { zone: timezone ?? '' })}</p>}
      <div className="actions"><Link className="btn" to={stepTo(2)}>{t('shop.key.change')}</Link><Link className="btn" to={stepTo(3)}>{t('meta.account.change')}</Link><Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link></div>
    </section>
  );
}

/** The first ones, and the rest behind a touch. */
function Some({ children }: { children: readonly ReactNode[] }) {
  const { t } = useI18n();
  const rest = children.slice(FIRST);
  return (
    <>
      <ul className="list">{children.slice(0, FIRST)}</ul>
      {rest.length > 0 && <details><summary>{t('meta.more.ads', { n: rest.length })}</summary><ul className="list">{rest}</ul></details>}
    </>
  );
}

/** The ads that nobody has said what they are. What they spend isn't in the accounts, and it is said. */
function Waits({ ads, onAnswered }: { ads: readonly MetaAd[]; onAnswered: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { place } = useWriteMeta();
  const { busy, error, run } = useTask<MessageKey>();
  const n = ads.length;
  const leaveOut = () => run(async () => {
    const failure = await place(ads.map(({ meta_ad: ad }) => ad), 'out');
    if (failure === null) onAnswered();
    return failure;
  });
  return (
    <section className="card">
      <h2>{t(n === 1 ? 'meta.waits.one' : 'meta.waits.other', { n })}</h2>
      <p>{t('meta.waits.out')}</p>
      <Some>
        {ads.map((ad) => (
          <li key={ad.meta_ad}>
            <div className="top">
              <div><h3 className="long">{ad.name}</h3><p className="muted small">{t('meta.ad.spent', { spent: money(ad, i18n) })}</p></div>
              <Link className="btn" to={placeOf(ad)} aria-label={`${t('meta.waits.tell')}: ${ad.name}`} preventScrollReset>{t('meta.waits.tell')}</Link>
            </div>
          </li>
        ))}
      </Some>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      {n > 1 && <div className="actions"><button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { void leaveOut(); }}>{t('meta.waits.rest')}</button></div>}
    </section>
  );
}

function Ads({ ads, since, nameOf }: { ads: readonly MetaAd[]; since: string; nameOf: (product: string | null) => string }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const brought = ({ chats, clicks }: MetaAd) => (chats === 0 && clicks > 0 ? t(clicks === 1 ? 'meta.ad.clicks.one' : 'meta.ad.clicks.other', { n: formatNumber(clicks, i18n) }) : t(chats === 1 ? 'meta.ad.chats.one' : 'meta.ad.chats.other', { n: formatNumber(chats, i18n) }));
  return (
    <section className="card">
      <div className="row"><h2>{t('meta.ads')}</h2><span className="muted small">{t('meta.ads.since', { day: dayName(since, locale) })}</span></div>
      {ads.length === 0 ? <p>{t('meta.ads.none')}</p> : (
        <Some>
          {ads.map((ad) => (
            <li key={ad.meta_ad}>
              <div className="row"><h3 className="long">{ad.name}</h3><strong className="num">{money(ad, i18n)}</strong></div>
              <div className="top">
                <p className="muted small">{ad.place === 'out' ? t('meta.ad.out') : `${nameOf(ad.product_id)}. ${brought(ad)}`}</p>
                <Link className="btn quiet" to={placeOf(ad)} aria-label={`${t('meta.ad.change')}: ${ad.name}`} preventScrollReset>{t('meta.ad.change')}</Link>
              </div>
            </li>
          ))}
        </Some>
      )}
    </section>
  );
}

function Working({ meta }: { meta: MetaRow }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const since = shownSince(meta);
  const [adRows, days, products] = [useMetaAds(), useMetaDays(since, meta.since ?? since), useProducts()];
  // Whoever has just answered: the focus goes to what is left, and not to the start of the page.
  const [answered, setAnswered] = useState(0);
  const onAnswered = () => { setAnswered((now) => now + 1); };
  const leave = () => { void navigate(HERE, { replace: true, preventScrollReset: true }); };
  if (adRows.data === undefined || days.data === undefined || products.data === undefined) return <DataNotice query={adRows.data === undefined ? adRows : days.data === undefined ? days : products} />;
  const nameOf = (product: string | null) => (product === null ? t('meta.ad.none') : products.data.find(({ id }) => id === product)?.name ?? '');
  const ads = adsWith(adRows.data, days.data);
  const out = new Set(ads.filter(({ place }) => place === 'out').map(({ meta_ad: ad }) => ad));
  const waits = ads.filter(({ place }) => place === null);
  const known = ads.filter(({ place }) => place !== null);
  const asked = adRows.data.find(({ meta_ad: ad }) => ad === params.get('ad'));
  return (
    <>
      <Trouble meta={meta} />
      <div className="columns">
        <div className="lists">
          <Today meta={meta} days={days.data.filter(({ meta_ad: ad }) => !out.has(ad))} waits={new Set(waits.map(({ meta_ad: ad }) => ad))} />
          <div key={answered} ref={answered > 0 ? focusHere : undefined} tabIndex={-1} className="lists">
            {waits.length > 0 && <Waits ads={waits} onAnswered={onAnswered} />}
            <Apart nameOf={nameOf} onAnswered={onAnswered} />
            {(known.length > 0 || waits.length === 0) && <Ads ads={known} since={since} nameOf={nameOf} />}
          </div>
        </div>
        <AccountCard meta={meta} />
      </div>
      {asked !== undefined && <PlaceForm key={asked.meta_ad} ad={asked} onDone={() => { leave(); onAnswered(); }} onClose={leave} />}
    </>
  );
}

/** What is spent in Meta: by itself or with a file. */
export function MetaScreen() {
  const { t } = useI18n();
  const premium = usePremium();
  const query = useMeta();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: meta } = query;
  const isKnown = premium.data !== undefined && meta !== undefined;
  return (
    <>
      <nav aria-label={t('nav.more')}><Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link></nav>
      <h1>{t('meta.title')}</h1>
      <DataNotice query={premium.data === undefined ? premium : query} />
      {isKnown && (!premium.data ? <Free meta={meta} /> : meta === null ? <Ways /> : meta.account === null ? <Unfinished /> : <Working meta={meta} />)}
      {meta !== undefined && meta !== null && params.get('open') === 'close' && <CloseSheet onClose={() => { void navigate(HERE, { replace: true, preventScrollReset: true }); }} />}
    </>
  );
}
