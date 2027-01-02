import type { UseQueryResult } from '@tanstack/react-query';
import { Link, useSearchParams } from 'react-router';

import { isTooSoon, kpis, type Period } from '../../supabase/functions/_shared/kpis.ts';
import { GROUP } from '../../supabase/functions/_shared/ledger.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { WAIT_DAYS } from '../../supabase/functions/_shared/outcome.ts';
import { dayOf, daySaid, daysName, daysOf, monthSaid, moveDay, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { MoneyTop } from '../ledger/MoneyTop.tsx';
import { isPeriod, useMonth, usePanel } from '../ledger/place.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { type OrderRow, useOpenOrders, useOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { ReportSheet } from '../reports/ReportSheet.tsx';
import { TimeLink } from '../time/TimeLink.tsx';
import { TimeSheet } from '../time/TimeSheet.tsx';
import { useTime } from '../time/useTime.ts';
import { useOfTest } from '../trials/useOfTest.ts';
import { useTests } from '../trials/useTests.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Select } from '../ui/Select.tsx';
import { ByProduct } from './ByProduct.tsx';
import { AdsPerOrder, AverageSale, Days, Delivered, Margin, PerHour, PerPeso } from './Figures.tsx';
import { MonthOptions } from './MonthOptions.tsx';
import { aroundMonth, weeksUpTo } from './period.ts';
import { WeeksChart } from './WeeksChart.tsx';
import { Compared, Missing, TooSoon, Uncosted } from './Won.tsx';

/** `month` is there only when the period is a whole one: the rest isn't compared with anything. */
interface Chosen { period: Period; month?: string; when: string; product: string | undefined; campaign: string | null }

function Figures({ period, month, when, product, campaign }: Chosen) {
  const { locale, t } = useI18n();
  const today = dayOf(new Date());
  const weeks = weeksUpTo(period.to < today ? period.to : today);
  const firstWeek = weeks[0]?.from ?? period.from;
  const entries = useEntries(month === undefined ? { from: firstWeek < period.from ? firstWeek : period.from, to: moveDay(period.to, 6) } : aroundMonth(month));
  const orders = useOrders(period);
  const waiting = useOpenOrders();
  const time = useTime(period);
  const { data: products = [] } = useProducts();

  const { test, of: mine, queries: needed } = useOfTest(campaign, product ?? null);

  const own = <T extends { product_id: string | null }>(rows: readonly T[] = []) => (product === undefined ? rows : rows.filter(({ product_id }) => product_id === product));
  const ownOrders = (rows?: readonly OrderRow[]) => (mine === undefined ? own(rows) : own(rows).filter(mine.isOrder));
  const shown = mine === undefined ? own(entries.data) : own(entries.data).filter(mine.isEntry);
  const figures = kpis({ entries: shown, orders: ownOrders(orders.data), time: mine === undefined ? own(time.data) : own(time.data).filter(mine.isEntry), period });
  const { kept, wentOut } = figures;
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  const of = test !== undefined ? 'campaign' : product !== undefined ? 'product' : undefined;
  /** What the business spent with no product to its name: left out of the figures of one, which look better without it. */
  const shared = (entries.data ?? []).reduce((sum, { type, day, main_minor, product_id }) => (product_id === null && GROUP[type] !== 'income' && day >= period.from && day <= period.to ? sum + main_minor : sum), 0);
  const outside = of !== undefined && shared > 0 && ` ${t('num.outside', { amount: pesos(shared) })}`;
  const queries: UseQueryResult[] = [entries, orders, waiting, time, ...needed];
  if (queries.some(({ data }) => data === undefined)) return <DataNotice query={queries.find(({ data }) => data === undefined) ?? entries} />;

  const isEmpty = wentOut === 0 && figures.cameIn === 0 && figures.placed === 0 && figures.finished === 0 && figures.minutes === 0;
  return (
    <>
      <DataNotice query={queries.find(({ isError }) => isError) ?? entries} />
      {isEmpty ? <><p>{t(of === undefined ? 'home.quiet' : `num.quiet.${of}`, { when })}</p><div className="actions"><TimeLink /></div></> : isTooSoon(figures) ? (
        <>
          <section className="card bleed">
            <h2>{t('ask.won')}</h2>
            <p>{wentOut > 0 && <>{t('early.lead')} <strong className="num">{pesos(wentOut)}</strong> {when}. </>}<TooSoon pending={period.to < today ? 0 : ownOrders(waiting.data).length} />{outside}</p>
          </section>
          <Missing figures={figures} of={of} />
        </>
      ) : (
        <>
          <section className="card bleed">
            <h2>{t('ask.won')}</h2>
            <div className="figures">
              <div>
                <h3>{t(kept < 0 ? 'ledger.lost' : 'num.kept')}</h3>
                <p className={`num figure ${kept < 0 ? 'neg' : ''}`}>{pesos(Math.abs(kept))}</p>
                <Uncosted n={figures.uncosted} month={month} />
                {month !== undefined && <Compared month={month} kept={kept} entries={shown} />}
                <p className="muted small">{t(of === undefined ? 'num.kept.what' : `num.kept.${of}`)}{outside}</p>
              </div>
              <Margin figures={figures} />
              <PerHour figures={figures} of={of} />
            </div>
          </section>
          <section className="card c6">
            <h2>{t('ask.ads')}</h2>
            <div className="figures"><AdsPerOrder figures={figures} of={of} /><PerPeso figures={figures} /></div>
          </section>
          <section className="card c6">
            <h2>{t('ask.arrive')}</h2>
            <div className="figures"><Delivered figures={figures} /><Days figures={figures} /><AverageSale figures={figures} /></div>
          </section>
        </>
      )}
      <div className={of === undefined && !isEmpty ? 'columns' : ''}>
        <div className="lists"><WeeksChart weeks={weeks} entries={shown} of={{ ...(product !== undefined && { product }), ...(test !== undefined && { campaign: test.id }) }} /></div>
        {!isEmpty && of === undefined && (
          <div className="side"><ByProduct period={period} entries={shown} orders={orders.data ?? []} names={new Map(products.map(({ id, name }) => [id, name]))} /></div>
        )}
      </div>
    </>
  );
}

const QUARTER = '3m';
const DATES = 'dates';

export function NumbersScreen() {
  const { locale, t } = useI18n();
  const [params, setParams] = useSearchParams();
  const { data: products = [] } = useProducts();
  const { data: tests = [] } = useTests();
  const month = useMonth();
  const report = usePanel('report');
  const today = dayOf(new Date());
  const kind = params.has('from') ? DATES : params.get('month') === QUARTER ? QUARTER : 'month';
  const dates = { from: params.get('from') ?? '', to: params.get('to') ?? '' };
  const product = params.get('product') ?? undefined;
  const quarter = { from: `${moveMonth(today.slice(0, 7), -2)}-01`, to: daysOf(today.slice(0, 7)).to };

  const campaigns = tests.filter(({ product_id }) => product_id === product);
  const campaign = product === undefined ? null : params.get('campaign');
  const change = (next: Record<string, string>) => { setParams({ ...(product !== undefined && { product }), ...(campaign !== null && { campaign }), ...next }, { replace: true, preventScrollReset: true }); };
  const choose = (value: string) => { change(value !== DATES ? { month: value } : { from: kind === QUARTER ? quarter.from : `${month}-01`, to: today }); };
  /** Changes one thing of the address, or takes it out when empty. */
  const set = (key: 'product' | 'campaign' | 'open', value: string) => {
    const next = new URLSearchParams(params);
    if (value === '') next.delete(key);
    else next.set(key, value);
    // A campaign is of a product.
    if (key === 'product') next.delete('campaign');
    setParams(next, { replace: true, preventScrollReset: true });
  };
  /** With its own days, up to when its last orders could be known: in another period most of it would be missing. */
  const choosePart = (id: string) => {
    const test = campaigns.find((one) => one.id === id);
    if (test === undefined) { set('campaign', ''); return; }
    const last = test.stopped_on === null ? today : moveDay(test.stopped_on, WAIT_DAYS);
    change({ campaign: id, from: test.started_on, to: last < today ? last : today });
  };
  const close = () => { set('open', ''); };
  const chosen = kind === 'month' ? { period: daysOf(month), month, when: t('when.month', { month: monthSaid(month, locale) }) }
    : kind === QUARTER ? { period: quarter, when: t('when.quarter') }
      : isPeriod(dates) ? { period: dates, when: t('when.dates', { days: daysName(dates, locale) }) } : null;

  return (
    <>
      <MoneyTop><Link className="btn" to={report} preventScrollReset><Icon name="down" />{t('report.title')}</Link></MoneyTop>
      <div className="pair">
        <Select label={t('period')} value={kind === 'month' ? month : kind} onChange={({ target }) => { choose(target.value); }}>
          <MonthOptions chosen={month} />
          <option value={QUARTER}>{t('period.quarter')}</option>
          <option value={DATES}>{t('period.dates')}</option>
        </Select>
        {kind === DATES && (['from', 'to'] as const).map((end) => (
          <Field key={end} label={t(`period.${end}`)} type="date" value={dates[end]} onChange={({ target }) => { change({ ...dates, [end]: target.value }); }} />
        ))}
        <Select label={t('num.product')} value={product ?? ''} onChange={({ target }) => { set('product', target.value); }}>
          <option value="">{t('num.product.all')}</option>
          {products.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </Select>
        {campaigns.length > 0 && (
          <Select label={t('num.campaign')} value={campaigns.find(({ id }) => id === campaign)?.id ?? ''} onChange={({ target }) => { choosePart(target.value); }}>
            <option value="">{t('num.campaign.all')}</option>
            {campaigns.map(({ id, started_on: day }) => <option key={id} value={id}>{daySaid(day, locale)}</option>)}
          </Select>
        )}
      </div>
      {chosen === null ? <p className="neg" role="alert">{t('period.wrong')}</p> : <Figures {...chosen} product={product} campaign={campaign} />}
      {params.get('open') === 'report' && <ReportSheet start={chosen?.period ?? daysOf(month)} onClose={close} />}
      {chosen !== null && params.get('open') === 'time' && <TimeSheet period={chosen.period} when={chosen.when} onClose={close} onSaved={(day) => {
        if (day >= chosen.period.from && day <= chosen.period.to) close();
        else change({ month: day.slice(0, 7) });
      }} />}
    </>
  );
}
