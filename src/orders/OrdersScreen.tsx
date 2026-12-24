import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { type OrderState, pendingMoney } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf, daysOf, monthName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { MoneyTop, MonthLinks, RecordLinks } from '../ledger/MoneyTop.tsx';
import { address, useMonth } from '../ledger/place.ts';
import { RecordSheet } from '../ledger/RecordSheet.tsx';
import { useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { ICON, type Move, OrderSheet } from './OrderSheet.tsx';
import { daysBetween, isLate, NEXT, sinceDay } from './steps.ts';
import { type OrderRow, useOpenOrders, useOrder, useOrders, useWriteOrder } from './useOrders.ts';

function OrderItem({ order, product, to, children }: { order: OrderRow; product: string; to: string; children?: ReactNode }) {
  const { locale, t } = useI18n();
  const day = sinceDay(order);
  const ago = new Intl.RelativeTimeFormat(REGION[locale], { numeric: 'auto' }).format(-daysBetween(day, dayOf(new Date())), 'day');
  return (
    <li>
      <div className="row">
        <Link to={to} preventScrollReset><strong>{product}</strong></Link>
        <span className="num">{formatMoney({ minor: order.amount_minor, currency: 'COP' }, locale)}</span>
      </div>
      <p className="muted small long">{t(`order.on.${order.state}`, { ago, day: dayName(day, locale) })}{order.note !== null && ` ${order.note}`}</p>
      {children}
    </li>
  );
}

/** What can be said of an order right from the list. Each one waits only for its own answer, so several can be marked in a row. */
function Moves({ order, move }: { order: OrderRow; move: Move }) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  return (
    <>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {NEXT[order.state].slice(0, order.state === 'placed' ? 1 : 2).map((state) => (
          <button key={state} type="button" className="btn" aria-disabled={busy} onClick={() => { void run(() => move(order, state, dayOf(new Date()))); }}><Icon name={ICON[state]} />{t(`order.do.${state}`)}</button>
        ))}
      </div>
    </>
  );
}

/** How the orders of a month ended. */
function Finished({ month, orders, link }: { month: string; orders: readonly OrderRow[]; link: ReactNode }) {
  const { locale, t } = useI18n();
  const count = (state: OrderState) => orders.filter((order) => order.state === state).length;
  const cancelled = count('cancelled');
  const rows = [[t('orders.done.delivered'), count('delivered')], [t('orders.done.returned'), count('returned')], ...(cancelled > 0 ? [[t('orders.done.cancelled'), cancelled] as const] : [])] as const;
  return (
    <section className="card">
      <h2>{t('orders.done', { month: monthName(month, locale) })}</h2>
      <table className="parts"><tbody>{rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td className="num">{value}</td></tr>)}</tbody></table>
      <div className="actions">{link}</div>
    </section>
  );
}

export function OrdersScreen() {
  const { locale, t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const month = useMonth();
  const showsDone = params.get('show') === 'done';
  const openId = params.get('open');

  const waiting = useOpenOrders();
  const { from, to } = daysOf(month);
  const ofMonth = useOrders({ from, to });
  const { data: products = [] } = useProducts();
  const names = new Map(products.map(({ id, name }) => [id, name]));
  const productOf = (order: OrderRow) => names.get(order.product_id) ?? t('order.one');

  const listed = [...(waiting.data ?? []), ...(ofMonth.data ?? [])].find(({ id }) => id === openId);
  const alone = useOrder(openId ?? '', openId !== null && openId !== 'new' && listed === undefined && waiting.isSuccess && ofMonth.isSuccess);
  const opened = listed ?? alone.data ?? undefined;

  const { busy, error, run } = useTask<MessageKey>();
  const [moved, setMoved] = useState<{ order: OrderRow; state: OrderState; day: string } | null>(null);

  const here = (open?: string) => address('/ledger/orders', { month, ...(showsDone && { show: 'done' }), ...(open !== undefined && { open }) });
  const goTo = (open?: string) => { void navigate(here(open), { replace: true, preventScrollReset: true }); };
  const { move: write } = useWriteOrder();
  const move: Move = async (order, state, day) => {
    const failure = await write(order.id, state, day);
    if (failure !== null) return failure;
    const undoes = state === 'placed' || (state === 'shipped' && order.state !== 'placed') || (state === 'delivered' && order.state === 'returned');
    setMoved(undoes || state === 'returned' ? null : { order, state, day });
    // Coming back has a question of its own: what it cost. Any other change closes its own panel, never another's.
    if (state === 'returned') goTo(order.id);
    else if (openId === order.id) goTo();
    return null;
  };

  const today = dayOf(new Date());
  const open = [...(waiting.data ?? [])].sort((a, b) => sinceDay(a).localeCompare(sinceDay(b)));
  const late = open.filter((order) => isLate(order, today));
  const ended = (ofMonth.data ?? []).filter((order) => order.state !== 'placed' && order.state !== 'shipped' && sinceDay(order) >= from && sinceDay(order) <= to)
    .sort((a, b) => sinceDay(b).localeCompare(sinceDay(a)));
  const pending = pendingMoney(open);

  const list = (title: string, orders: readonly OrderRow[], why?: string) => (orders.length === 0 ? null : (
    <section className="card">
      <h2>{title}</h2>
      {why !== undefined && <p className="muted small">{why}</p>}
      <ul className="list">
        {orders.map((order) => (
          <OrderItem key={order.id} order={order} product={productOf(order)} to={here(order.id)}><Moves order={order} move={move} /></OrderItem>
        ))}
      </ul>
    </section>
  ));

  return (
    <>
      <MoneyTop><RecordLinks to={here('new')} /></MoneyTop>
      <DataNotice query={showsDone ? ofMonth : waiting} />
      {moved !== null && (
        <div className="notice pinned" role="status">
          <p>{t(`order.moved.${moved.state}`, { product: productOf(moved.order), day: moved.day === today ? t('day.now') : t('day.on', { day: dayName(moved.day, locale) }) })}</p>
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { void run(() => move(moved.order, moved.order.state, sinceDay(moved.order))); }}>{t('order.undo')}</button>
        </div>
      )}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="columns">
        <div className="lists">
          {showsDone ? ofMonth.data !== undefined && (ended.length === 0 ? <p>{t('orders.done.none', { month: monthName(month, locale) })}</p> : (
            <section className="card">
              <h2>{t('orders.done.all')}</h2>
              <ul className="list">{ended.map((order) => <OrderItem key={order.id} order={order} product={productOf(order)} to={here(order.id)} />)}</ul>
            </section>
          )) : waiting.data !== undefined && (open.length === 0 ? <p>{t('orders.empty')}</p> : (
            <>
              {list(t(late.length === 1 ? 'orders.late.one' : 'orders.late.other', { n: late.length }), late, t('orders.late.why'))}
              {list(t('orders.shipped'), open.filter((order) => order.state === 'shipped' && !isLate(order, today)))}
              {list(t('orders.placed'), open.filter(({ state }) => state === 'placed'))}
            </>
          ))}
        </div>
        <div className="side">
          {pending.orders > 0 && (
            <section className="card">
              <h2>{t('orders.pending')}</h2>
              <p className="hero num">{formatMoney({ minor: pending.minor, currency: 'COP' }, locale)}</p>
              <p>{t(pending.orders === 1 ? 'orders.pending.one' : 'orders.pending.other', { n: pending.orders })}</p>
            </section>
          )}
          {ofMonth.data !== undefined && (
            <Finished month={month} orders={ended} link={showsDone ? (
              <>
                <MonthLinks month={month} to={(other) => address('/ledger/orders', { month: other, show: 'done' })} />
                <Link className="btn" to={address('/ledger/orders')}>{t('orders.back')}</Link>
              </>
            ) : (
              <Link className="btn" to={address('/ledger/orders', { show: 'done' })}>{t(ended.length === 0 ? 'orders.done.before' : ended.length === 1 ? 'orders.done.see.one' : 'orders.done.see.other', { n: ended.length })}</Link>
            )} />
          )}
        </div>
      </div>
      {openId === 'new' && <RecordSheet type="sale" product={params.get('product')} onClose={() => { goTo(); }} />}
      {opened !== undefined && <OrderSheet key={opened.id} order={opened} product={productOf(opened)} move={move} onClose={() => { goTo(); }} />}
    </>
  );
}
