import { Link, useSearchParams } from 'react-router';

import { testsAvailable } from '../../supabase/functions/_shared/budget.ts';
import { type Kpis, kpis, pendingMoney } from '../../supabase/functions/_shared/kpis.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { TestBoxes } from '../budget/TestBoxes.tsx';
import { capital, dayOf, daysOf, monthSaid } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { RecordLink } from '../ledger/MoneyTop.tsx';
import { address, useMonth } from '../ledger/place.ts';
import { type EntryRow, useEntries } from '../ledger/useEntries.ts';
import { ByProduct } from '../numbers/ByProduct.tsx';
import { AdsPerOrder, Delivered, PerHour } from '../numbers/Figures.tsx';
import { MonthOptions } from '../numbers/MonthOptions.tsx';
import { aroundMonth, weeksUpTo } from '../numbers/period.ts';
import { WeeksChart } from '../numbers/WeeksChart.tsx';
import { Compared, isTooSoon, Missing, TooSoon } from '../numbers/Won.tsx';
import { isLate } from '../orders/steps.ts';
import { type OrderRow, useOpenOrders, useOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { type Profile, useProfile } from '../profile/useProfile.ts';
import { useTime } from '../time/useTime.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { type Part, Ruler } from '../ui/Ruler.tsx';
import { OrderCalendar } from './OrderCalendar.tsx';

function usePesos() {
  const { locale } = useI18n();
  return (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
}

function BudgetCard({ profile, spent }: { profile: Profile; spent: number }) {
  const { t } = useI18n();
  const pesos = usePesos();
  const { monthly_test_budget: monthly, max_loss_per_test: loss } = profile;
  // NOTE: no test is running until tests exist; what they hold is subtracted here then.
  const tests = monthly === null || loss === null ? 0 : testsAvailable({ monthly, spentThisMonth: spent, unspentRunning: 0, maxLossPerTest: loss });
  const free = (monthly ?? 0) - spent;

  return (
    <section className="card">
      <h2>{t('budget.title')}</h2>
      {monthly === null || loss === null ? (
        <p>{t('budget.missing')}</p>
      ) : (
        <div className="pairs">
          <div className="said">
            <p>
              {tests === 0 ? t('budget.none') : <>{t('budget.fits')} <strong>{t(tests === 1 ? 'budget.test.one' : 'budget.test.other', { n: tests })}</strong>.</>}
            </p>
            <TestBoxes spent={spent} tests={tests} loss={loss} spare={free - tests * loss} />
            <p className="muted small">{spent === 0 ? t('budget.detail', { monthly: pesos(monthly), loss: pesos(loss) }) : t('budget.each', { loss: pesos(loss) })}</p>
          </div>
          {spent > 0 && (
            <table className="parts">
              <tbody>
                <tr><th scope="row">{t('budget.month')}</th><td className="num">{pesos(monthly)}</td></tr>
                <tr><th scope="row">{t('budget.spent')}</th><td className="num">{pesos(-spent)}</td></tr>
                <tr><th scope="row"><strong>{t(free < 0 ? 'budget.over' : 'budget.free')}</strong></th><td className="num"><strong className={free < 0 ? 'neg' : ''}>{pesos(Math.abs(free))}</strong></td></tr>
              </tbody>
            </table>
          )}
        </div>
      )}
      <div className="actions">
        <Link className="btn" to="/more?open=budget">{t(monthly === null ? 'budget.set' : 'budget.edit')}</Link>
      </div>
    </section>
  );
}

function Start() {
  const { t } = useI18n();
  return (
    <section className="card bleed c7">
      <h2 className="lead">{t('empty.title')}</h2>
      <p>{t('empty.text')}</p>
      <ol className="steps">
        <li><strong>{t('empty.1')}</strong><p className="muted">{t('empty.1.text')}</p></li>
        <li><strong>{t('empty.2')}</strong><p className="muted">{t('empty.2.text')}</p></li>
        <li><strong>{t('empty.3')}</strong><p className="muted">{t('empty.3.text')}</p></li>
      </ol>
      <div className="actions">
        <Link className="btn primary" to="/camera"><Icon name="camera" />{t('empty.check')}</Link>
        <Link className="btn" to="/ledger?open=new">{t('empty.log')}</Link>
      </div>
    </section>
  );
}

const PARTS = ['product', 'shipping', 'fees', 'ads', 'other'] as const;

/** What was left of the month, before anything else. `waiting` has the orders that may still arrive, only for the month under way. */
function Kept({ month, figures, entries, waiting }: { month: string; figures: Kpis; entries: readonly EntryRow[]; waiting: readonly OrderRow[] }) {
  const { locale, t } = useI18n();
  const pesos = usePesos();
  const { cameIn, wentOut, kept, placed, delivered, margin } = figures;
  const when = t('when.month', { month: monthSaid(month, locale) });
  const pending = pendingMoney(waiting);
  const hero = (amount: number, bad = false) => <p className={`hero num ${bad ? 'neg' : ''}`}>{pesos(amount)}</p>;

  if (isTooSoon(figures)) {
    if (wentOut === 0) return <section className="card bleed"><p>{pending.orders === 0 && placed === 0 ? t('home.quiet', { when }) : <TooSoon pending={pending.orders} />}</p></section>;
    return <section className="card bleed"><h2>{t('early.lead')}</h2>{hero(wentOut)}<p>{when}. <TooSoon pending={pending.orders} /></p></section>;
  }
  const isLoss = kept < 0;
  const parts: Part[] = PARTS.map((kind) => ({ kind, label: t(`part.${kind}`), minor: figures.parts[kind] })).filter(({ minor }) => minor > 0);
  return (
    <section className="card bleed">
      <div className="pairs">
        <div className="said">
          <h2>{t(isLoss ? 'home.lost' : 'home.kept', { when: capital(when) })}</h2>
          {hero(Math.abs(kept), isLoss)}
          <p>
            {isLoss ? t('home.lost.of', { in: pesos(cameIn), out: pesos(wentOut) })
              : t(delivered === 0 ? 'home.of' : delivered === 1 ? 'home.of.one' : 'home.of.other', { amount: pesos(cameIn), n: delivered })}
          </p>
        </div>
        <div className="said">
          {margin !== null && <p>{t(isLoss ? 'num.margin.loss' : 'num.margin.what', { n: Math.abs(Math.round(margin * 100)) })}</p>}
          <Compared month={month} kept={kept} entries={entries} />
        </div>
      </div>
      <Ruler parts={[...parts, { kind: 'kept', label: t(isLoss ? 'ledger.lost' : 'ledger.kept'), minor: kept }]} />
      {pending.orders > 0 && (
        <div className="aside"><p>{t(pending.orders === 1 ? 'home.pending.one' : 'home.pending.other', { n: pending.orders })}</p><strong className="num">{pesos(pending.minor)}</strong></div>
      )}
    </section>
  );
}

function ToDo({ late }: { late: number }) {
  const { t } = useI18n();
  if (late === 0) return null;
  return (
    <section className="card todo">
      <h2>{t('todo.title')}</h2>
      <div className="row">
        <p><strong>{t(late === 1 ? 'todo.late.one' : 'todo.late.other', { n: late })}.</strong> {t(late === 1 ? 'todo.late.why.one' : 'todo.late.why.other')}</p>
        <Link className="btn primary" to={address('/ledger/orders')}>{t('ledger.pending.see')}</Link>
      </div>
    </section>
  );
}

export function HomeScreen() {
  const { t } = useI18n();
  const [, setParams] = useSearchParams();
  const month = useMonth();
  const today = dayOf(new Date());
  const isNow = month === today.slice(0, 7);
  const period = daysOf(month);
  const weeks = weeksUpTo(isNow ? today : period.to);

  const profile = useProfile();
  const entries = useEntries(aroundMonth(month));
  const orders = useOrders(period);
  const waiting = useOpenOrders();
  const time = useTime(period);
  const { data: products = [] } = useProducts();
  const queries = [entries, orders, waiting, time, profile];
  const isReady = entries.data !== undefined && orders.data !== undefined && waiting.data !== undefined && time.data !== undefined;

  const open = isNow ? waiting.data ?? [] : [];
  const figures = kpis({ entries: entries.data ?? [], orders: orders.data ?? [], time: time.data ?? [], period });
  const isNew = isNow && entries.data?.length === 0 && orders.data?.length === 0 && open.length === 0;
  const isQuiet = figures.cameIn === 0 && figures.wentOut === 0 && figures.placed === 0 && figures.finished === 0 && figures.minutes === 0;
  const budget = isNow && profile.data !== undefined && <BudgetCard profile={profile.data} spent={figures.parts.ads} />;

  return (
    <>
      <header className="top">
        <h1>{t('home.title')}</h1>
        {!isNew && (
          <div className="actions">
            <div className="field">
              <select aria-label={t('period')} value={month} onChange={({ target }) => { setParams({ month: target.value }, { replace: true, preventScrollReset: true }); }}><MonthOptions chosen={month} /></select>
            </div>
            <RecordLink to="/ledger?open=new" />
          </div>
        )}
      </header>
      <DataNotice query={queries.find(({ data }) => data === undefined) ?? queries.find(({ isError }) => isError) ?? entries} />
      {isReady && (isNew ? <><Start />{budget}</> : (
        <>
          <Kept month={month} figures={figures} entries={entries.data} waiting={open} />
          <ToDo late={open.filter((order) => isLate(order, today)).length} />
          {budget}
          {!isQuiet && (isTooSoon(figures) ? <Missing figures={figures} /> : (
            <div className="pairs three">
              <section className="card"><h2>{t('ask.ads')}</h2><div className="figures"><AdsPerOrder figures={figures} /></div></section>
              <section className="card"><h2>{t('ask.arrive')}</h2><div className="figures"><Delivered figures={figures} /></div></section>
              <section className="card"><h2>{t('ask.hour')}</h2><div className="figures"><PerHour figures={figures} /></div></section>
            </div>
          ))}
          <div className="pairs">
            <WeeksChart weeks={weeks} entries={entries.data} />
            <OrderCalendar month={month} orders={orders.data} />
          </div>
          {!isTooSoon(figures) && <ByProduct period={period} entries={entries.data} orders={orders.data} names={new Map(products.map(({ id, name }) => [id, name]))} />}
        </>
      ))}
    </>
  );
}
