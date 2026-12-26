import { type ReactNode, useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { kpis } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { mayHaveSpent } from '../../supabase/functions/_shared/outcome.ts';
import { capital, dayName, dayOf, daysName, moveDay, weekdayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { pesos } from '../market/words.ts';
import { HERE } from '../meta/parts.tsx';
import { isQuiet, type MetaRow, useApart, useMeta, useMetaAds } from '../meta/useMeta.ts';
import { isLate } from '../orders/steps.ts';
import { useOpenOrders } from '../orders/useOrders.ts';
import { useProfile } from '../profile/useProfile.ts';
import { useShopNeeds } from '../shop/useSales.ts';
import { stopOf, useShop } from '../shop/useShop.ts';
import { pageOf, type Tested, useTested } from '../trials/useTested.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { ChooseSheet } from './ChooseSheet.tsx';
import { PushCard, useOffer } from './PushCard.tsx';
import { type NoticeRow, useNotices, useSeen } from './useNotices.ts';

/** One notice: what it is about, as the way there, and what is true of it now. */
function Line({ notice, isNew, icon, to, title, children }: { notice: NoticeRow; isNew: boolean; icon: IconName; to: string; title: string; children: ReactNode }) {
  const { locale, t } = useI18n();
  const day = dayOf(notice.created_at);
  const time = new Intl.DateTimeFormat(REGION[locale], { hour: 'numeric', minute: '2-digit' });
  const link = <Link to={to}>{title}</Link>;
  return (
    <li className="alert">
      <Icon name={icon} />
      <div>
        <p>{isNew ? <strong>{link}</strong> : link}</p>
        {children !== null && <p>{children}</p>}
        <p className="muted small">{day === dayOf(new Date()) ? t('day.today', { day: time.format(new Date(notice.created_at)) }) : capital(weekdayName(day, locale))}</p>
      </div>
    </li>
  );
}

type Of = { notice: NoticeRow; isNew: boolean };

function Limit({ tested: { test, name, figures }, ...of }: Of & { tested: Tested }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { n, guessed } = of.notice;
  const isReached = n === 100;
  const money = { spent: pesos(figures.spent, i18n), limit: pesos(test.loss_limit, i18n) };
  const text = () => {
    if (test.stopped_on !== null) return t('notices.limit.stopped');
    // The limit was raised, or an amount corrected, since it was written.
    if ((guessed ? mayHaveSpent(test, figures) : figures.spent) * 100 < test.loss_limit * (n ?? 0)) return t('notices.limit.past', money);
    if (guessed) return t(isReached ? 'notices.limit.guess.over' : 'notices.limit.guess.near');
    return `${t('tests.spent', money)} ${t(isReached ? 'notices.limit.stop' : 'notices.limit.decide')}`;
  };
  return <Line {...of} icon="bell" to={pageOf(test)} title={t(guessed ? 'notices.limit.guess' : isReached ? 'notices.limit.over' : 'notices.limit.near', { name })}>{text()}</Line>;
}

function Done({ tested: { test, name, figures: { kept, missing }, outcome }, ...of }: Of & { tested: Tested }) {
  const i18n = useI18n();
  const { t } = i18n;
  const text = () => {
    if (outcome === 'pending') return `${t('test.waiting')}.`;
    if (outcome === 'inconclusive') return t('notices.done.unsure');
    const money = missing.length > 0 ? '' : ` ${t(kept < 0 ? 'notices.done.lost' : 'notices.done.kept', { amount: pesos(Math.abs(kept), i18n) })}`;
    return `${t(outcome === 'won' ? 'result.won' : 'result.lost')}.${money}`;
  };
  return <Line {...of} icon="check" to={pageOf(test)} title={t('notices.done.title', { name })}>{text()}</Line>;
}

function Late({ waiting, ...of }: Of & { waiting: number }) {
  const { t } = useI18n();
  const n = of.notice.n ?? 0;
  return (
    <Line {...of} icon="truck" to={address('/ledger/orders')} title={t(n === 1 ? 'todo.late.one' : 'todo.late.other', { n })}>
      {waiting === 0 ? t('notices.late.none') : t(n === 1 ? 'todo.late.why.one' : 'todo.late.why.other')}
    </Line>
  );
}

function Shop(of: Of) {
  const { t } = useI18n();
  const { waiting: { length: waiting }, missing: { length: missing }, isKnown } = useShopNeeds();
  const n = of.notice.n ?? 0;
  const text = () => {
    if (waiting + missing === 0) return t('notices.shop.none');
    const parts = [waiting > 0 && t(waiting === 1 ? 'notices.shop.waits.one' : 'notices.shop.waits.other', { n: waiting }), missing > 0 && t(missing === 1 ? 'notices.shop.missing.one' : 'notices.shop.missing.other', { n: missing })];
    return parts.filter(Boolean).join(' ');
  };
  return (
    <Line {...of} icon="box" to={isKnown && waiting + missing === 0 ? '/more/shop' : address('/ledger/orders')} title={t(n === 1 ? 'notices.shop.one' : 'notices.shop.other', { n })}>
      {isKnown ? text() : null}
    </Line>
  );
}

/** Nothing came from the shop for a while, or it came with another key. */
function Stopped(of: Of) {
  const { t } = useI18n();
  const { data: shop } = useShop();
  const stop = shop === undefined || shop === null ? undefined : stopOf(shop);
  return (
    <Line {...of} icon="box" to="/more/shop" title={t('notices.shop.stopped')}>
      {stop === undefined ? null : stop === null ? t('notices.shop.back') : stop === 'refused' ? t('notices.shop.refused') : `${t('shop.quiet', { n: stop })}.`}
    </Line>
  );
}

/** What Meta left for the person, and whether it is still so. */
function Meta(of: Of) {
  const { locale, t } = useI18n();
  const { data: meta } = useMeta();
  const { data: ads } = useMetaAds(of.notice.kind === 'meta_ads');
  const { data: apart } = useApart(of.notice.kind === 'meta_apart');
  const { kind, day, n } = of.notice;
  const about = (): { title: string; isSo: (meta: MetaRow) => boolean; what: MessageKey; over: MessageKey } => {
    if (kind === 'meta_account') return { title: t('meta.trouble.account'), isSo: ({ trouble }) => trouble === 'account', what: 'meta.trouble.account.what', over: 'notices.meta.works' };
    if (kind === 'meta_key') return { title: t('notices.meta.key'), isSo: ({ trouble }) => trouble === 'key', what: 'notices.meta.key.what', over: 'notices.meta.works' };
    if (kind === 'meta_ends') return { title: t('notices.meta.ends', { day: dayName(day, locale) }), isSo: ({ key_ends_on: ends }) => ends === day, what: 'notices.meta.ends.what', over: 'notices.meta.changed' };
    if (kind === 'meta_quiet') return { title: t('notices.meta.quiet'), isSo: isQuiet, what: 'notices.meta.quiet.what', over: 'notices.meta.back' };
    if (kind === 'meta_apart') return { title: t('meta.apart'), isSo: () => (apart?.length ?? 0) > 0, what: 'notices.meta.apart.what', over: 'notices.meta.answered' };
    return { title: t(n === 1 ? 'meta.waits.one' : 'meta.waits.other', { n: n ?? 0 }), isSo: () => ads?.some(({ place }) => place === null) === true, what: 'meta.waits.out', over: 'notices.meta.told' };
  };
  const { title, isSo, what, over } = about();
  const isKnown = meta !== undefined && (kind !== 'meta_ads' || ads !== undefined) && (kind !== 'meta_apart' || apart !== undefined);
  return <Line {...of} icon="chart" to={HERE} title={title}>{!isKnown ? null : t(meta === null ? 'notices.meta.closed' : isSo(meta) ? what : over)}</Line>;
}

function Week(of: Of) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const from = of.notice.day;
  const week = { from, to: moveDay(from, 6) };
  const { data: entries } = useEntries(week);
  const kept = entries === undefined ? null : kpis({ entries, orders: [], time: [], period: week }).kept;
  return (
    <Line {...of} icon="chart" to={address('/ledger', { week: from })} title={t('week.title', { days: daysName(week, locale) })}>
      {kept !== null && `${capital(kept === 0 ? t('week.even') : t(kept > 0 ? 'week.won' : 'week.lost', { amount: pesos(Math.abs(kept), i18n) }))}.`}
    </Line>
  );
}

export function NoticesScreen() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { data: profile } = useProfile();
  const notices = useNotices();
  const orders = useOpenOrders();
  const { tested, query } = useTested();
  const seen = useSeen();
  const offer = useOffer();
  // What was new on arriving stays so until the next visit.
  const [arrived] = useState(() => Date.now());
  const isNew = ({ seen_at }: NoticeRow) => seen_at === null || Date.parse(seen_at) >= arrived;

  const last = notices.data?.[0]?.created_at;
  const hasNew = notices.data?.some(({ seen_at }) => seen_at === null) === true;
  const isReady = notices.data !== undefined && tested !== undefined && orders.data !== undefined;
  useEffect(() => {
    if (isReady && hasNew && last !== undefined) void seen(last);
  }, [isReady, hasNew, last, seen]);

  const today = dayOf(new Date());
  const waiting = (orders.data ?? []).filter((order) => isLate(order, today)).length;
  const line = (notice: NoticeRow) => {
    const { key } = notice;
    const of = { notice, isNew: isNew(notice) };
    if (notice.kind === 'late') return <Late key={key} {...of} waiting={waiting} />;
    if (notice.kind === 'shop') return notice.n === 0 ? <Stopped key={key} {...of} /> : <Shop key={key} {...of} />;
    if (notice.kind.startsWith('meta')) return <Meta key={key} {...of} />;
    if (notice.kind === 'week') return <Week key={key} {...of} />;
    const about = tested?.find(({ test }) => test.id === notice.test_id);
    if (about === undefined) return null;
    return notice.kind === 'limit' ? <Limit key={key} {...of} tested={about} /> : <Done key={key} {...of} tested={about} />;
  };
  const queries = [notices, orders, query];
  return (
    <>
      <header className="top">
        <h1>{t('notices.title')}</h1>
        <div className="actions"><Link className="btn" to="?open=choose" preventScrollReset><Icon name="edit" />{t('notices.choose')}</Link></div>
      </header>
      <DataNotice query={queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? notices} />
      {isReady && (
        <section className={`card bleed ${offer === null ? '' : 'c7'}`}>
          {notices.data.length === 0 ? <p>{t('notices.none')}</p> : <ul className="list" aria-label={t('notices.title')}>{notices.data.map(line)}</ul>}
        </section>
      )}
      {isReady && offer !== null && <PushCard {...offer} />}
      {params.get('open') === 'choose' && profile !== undefined && <ChooseSheet profile={profile} onClose={() => { void navigate('/notices', { replace: true, preventScrollReset: true }); }} />}
    </>
  );
}
