import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { kpis, type Period, pendingMoney } from '../../supabase/functions/_shared/kpis.ts';
import { type EntryGroup, GROUP } from '../../supabase/functions/_shared/ledger.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { capital, dayName, dayOf, daySaid, daysName, daysOf, monthName, monthSaid, moveDay, weekdayName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { useOpenOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { useOfTest } from '../trials/useOfTest.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Amount } from './Amount.tsx';
import { dollarsText, EntrySheet } from './EntrySheet.tsx';
import { isIncome, type Line, linesOf } from './lines.ts';
import { MoneyTop, MonthLinks, RecordLinks } from './MoneyTop.tsx';
import { address, useMonth, useWeek } from './place.ts';
import { RecordSheet } from './RecordSheet.tsx';
import { type EntryRow, useEntries } from './useEntries.ts';

const ICONS: Record<EntryGroup, IconName> = { income: 'money', product: 'box', shipping: 'truck', fees: 'money', ads: 'chart', other: 'money' };
const SHOWN = ['all', 'in', 'out'] as const;
function EntryItem({ line: { entry, before, cancelled }, product, to }: { line: Line; product: string | undefined; to: string }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const on = (moment: string) => dayName(dayOf(moment), locale);
  const previous = before.at(-1);
  const dollars = dollarsText(entry, i18n);
  return (
    <li className="entry">
      <Icon name={ICONS[GROUP[entry.type]]} />
      <div>
        <Link to={to} preventScrollReset><strong>{t(`type.${entry.type}`)}</strong></Link>
        <div className="muted small">
          {product !== undefined && <p>{product}</p>}
          {entry.note !== null && <p className="long">{entry.note}</p>}
          {dollars !== null && <p>{dollars}</p>}
          {cancelled !== undefined && <p>{t('entry.cancelled', { day: on(cancelled.created_at) })}</p>}
          {cancelled === undefined && entry.replaces !== null && (previous !== undefined && previous.amount_minor !== entry.amount_minor
            ? <p>{t('entry.corrected', { before: formatMoney({ minor: previous.amount_minor, currency: previous.currency }, locale), day: on(entry.created_at) })}</p>
            : <p>{t('entry.changed', { day: on(entry.created_at) })}</p>)}
        </div>
      </div>
      <p className="amounts">
        {previous !== undefined && previous.main_minor !== entry.main_minor && <Amount entry={previous} old />}
        <Amount entry={entry} old={cancelled !== undefined} />
      </p>
    </li>
  );
}

function Summary({ title, period, entries, children }: { title: string; period: Period; entries: readonly EntryRow[]; children: ReactNode }) {
  const { locale, t } = useI18n();
  const { cameIn, wentOut, kept } = kpis({ entries, orders: [], time: [], period });
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  return (
    <section className="card">
      <h2>{title}</h2>
      <table className="parts">
        <tbody>
          <tr><th scope="row">{t('ledger.in')}</th><td>{pesos(cameIn)}</td></tr>
          <tr><th scope="row">{t('ledger.out')}</th><td>{pesos(-wentOut)}</td></tr>
          <tr><th scope="row"><strong>{t('ledger.kept')}</strong></th><td><strong className={kept < 0 ? 'neg' : ''}>{pesos(kept)}</strong></td></tr>
        </tbody>
      </table>
      {children}
    </section>
  );
}

/** What the orders on their way may bring. Apart from the month, because it isn't profit yet. */
function Pending() {
  const { locale, t } = useI18n();
  const { orders, minor } = pendingMoney(useOpenOrders().data ?? []);
  if (orders === 0) return null;
  return (
    <section className="card">
      <h2>{t('ledger.pending')}</h2>
      <div className="row"><p>{t(orders === 1 ? 'ledger.pending.one' : 'ledger.pending.other', { n: orders })}</p><span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span></div>
      <p className="muted small">{t('ledger.pending.what')}</p>
      <div className="actions"><Link className="btn" to={address('/ledger/orders')}>{t('ledger.pending.see')}</Link></div>
    </section>
  );
}

export function LedgerScreen() {
  const { locale, t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [shown, setShown] = useState<(typeof SHOWN)[number]>('all');
  const today = dayOf(new Date());
  const month = useMonth();
  const open = params.get('open');
  const week = useWeek();
  const period = week ?? daysOf(month);
  const product = week === undefined ? null : params.get('product');
  const { test, of, queries: needed } = useOfTest(product === null ? null : params.get('campaign'), product);
  /** Where to go back to when a panel closes. */
  const place = week === undefined ? { month } : { week: week.from, ...(product !== null && { product }), ...(test !== undefined && { campaign: test.id }) };
  const read = useEntries(period);
  const query = [read, ...needed].find(({ data }) => data === undefined) ?? read;
  const entries = query.data === undefined ? undefined : read.data?.filter((entry) => (product === null || entry.product_id === product) && (of?.isEntry(entry) ?? true));
  const { data: products = [] } = useProducts();
  const productNames = new Map(products.map(({ id, name }) => [id, name]));
  const productOf = ({ product_id: id }: EntryRow) => (id === null ? undefined : productNames.get(id));

  const goTo = (to: string) => { void navigate(to, { replace: true, preventScrollReset: true }); };
  const close = () => { goTo(address('/ledger', place)); };
  const saved = (day: string) => { goTo(address('/ledger', { month: day.slice(0, 7) })); };
  const all = linesOf(entries ?? []);
  const lines = all.filter(({ replaced }) => !replaced);
  const visible = lines.filter(({ entry }) => shown === 'all' || isIncome(entry) === (shown === 'in'));
  const days = [...new Set(visible.map(({ entry }) => entry.day))];
  const heading = (day: string) => (day === today ? t('day.today', { day: dayName(day, locale) })
    : day === moveDay(today, -1) ? t('day.yesterday', { day: dayName(day, locale) }) : capital(weekdayName(day, locale)));
  // Even one replaced from another device in the meantime: closing its panel would hide why it can't be corrected.
  const opened = all.find(({ entry }) => entry.id === open);

  return (
    <>
      <MoneyTop><RecordLinks to={address('/ledger', { ...place, open: 'new' })} /></MoneyTop>
      <DataNotice query={query} />
      {entries !== undefined && (
        <div className="columns">
          <div className="side">
            {week === undefined ? (
              <Summary title={capital(monthName(month, locale))} period={period} entries={entries}><MonthLinks month={month} to={(other) => address('/ledger', { month: other })} /></Summary>
            ) : (
              <Summary title={t('week.title', { days: daysName(week, locale) })} period={week} entries={entries}>
                {product !== null && <p className="muted small">{productNames.get(product)}{test !== undefined && `. ${t('num.campaign.of', { day: daySaid(test.started_on, locale) })}`}</p>}
                <div className="actions"><Link className="btn quiet" to={address('/ledger', { month: week.from.slice(0, 7) })}>{t('week.clear', { month: monthSaid(week.from.slice(0, 7), locale) })}</Link></div>
              </Summary>
            )}
            <Pending />
          </div>
          <div className="lists">
            <div className="pick" role="radiogroup" aria-label={t('ledger.show')}>
              {SHOWN.map((option) => (
                <label key={option}><input type="radio" name="shown" checked={shown === option} onChange={() => { setShown(option); }} />{t(`ledger.show.${option}`)}</label>
              ))}
            </div>
            {days.length === 0 && <p>{t(lines.length === 0 ? 'ledger.empty' : 'ledger.empty.shown', { month: week === undefined ? monthName(month, locale) : t('week.days') })}</p>}
            {days.map((day) => (
              <section className="card" key={day}>
                <h2>{heading(day)}</h2>
                <ul className="list">
                  {visible.filter(({ entry }) => entry.day === day)
                    .map((line) => <EntryItem key={line.entry.id} line={line} product={productOf(line.entry)} to={address('/ledger', { ...place, open: line.entry.id })} />)}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
      {open === 'new' && <RecordSheet onClose={close} />}
      {open === 'ads' && <RecordSheet type="ad_spend" product={params.get('product')} onClose={close} />}
      {opened !== undefined && <EntrySheet key={opened.entry.id} line={opened} product={productOf(opened.entry)} onClose={close} onSaved={saved} />}
    </>
  );
}
