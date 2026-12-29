import { type SyntheticEvent, useRef, useState } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { type EntryType, GROUP } from '../../supabase/functions/_shared/ledger.ts';
import { formatMoney, parseAmount } from '../../supabase/functions/_shared/money.ts';
import { useCampaigns } from '../campaigns/useCampaign.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem } from '../ledger/amounts.ts';
import { EntryForm } from '../ledger/EntryForm.tsx';
import { type EntryRow, useOrderEntries, useWriteEntry } from '../ledger/useEntries.ts';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { OrderForm } from './OrderForm.tsx';
import { OtherParts } from './OtherParts.tsx';
import { isSameParcel, NEXT, sinceDay, stepBack, numberOf } from './steps.ts';
import { type OrderRow, useParts } from './useOrders.ts';

/** `from` is where the order is now, if it isn't where `order` says. */
export type Move = (order: OrderRow, state: OrderState, day: string, from?: OrderState) => Promise<MessageKey | null>;

export const ICON = { shipped: 'truck', delivered: 'check', returned: 'cross' } as const;

const SETTLED = { placed: 'order.leaves', shipped: 'order.leaves', delivered: 'order.left', returned: 'order.lost', cancelled: 'order.lost' } as const;

/** What each kind of cost adds up to, corrections included. */
function costsOf(entries: readonly EntryRow[]): [EntryType, number][] {
  const costs = new Map<EntryType, number>();
  for (const { type, main_minor } of entries) if (GROUP[type] !== 'income' && type !== 'refund') costs.set(type, (costs.get(type) ?? 0) + main_minor);
  return [...costs].filter(([, minor]) => minor !== 0);
}

function Steps({ order }: { order: OrderRow }) {
  const { locale, t } = useI18n();
  const done = ([['placed', order.placed_on], ['shipped', order.shipped_on], ['delivered', order.delivered_on], ['returned', order.returned_on], ['cancelled', order.cancelled_on]] as const)
    .filter((step): step is [OrderState, string] => step[1] !== null);
  return (
    <ol className="steps">
      {done.map(([state, day]) => <li key={state} className="done"><strong>{t(`order.step.${state}`)}</strong><p className="muted">{dayName(day, locale)}</p></li>)}
      {order.state === 'placed' && <li><strong>{t('order.step.send')}</strong></li>}
      {order.state === 'shipped' && <li><strong>{t('order.step.end')}</strong>{order.shop_number !== null && <p className="muted">{t('order.step.end.shop')}</p>}</li>}
    </ol>
  );
}

function Costs({ order, entries }: { order: OrderRow; entries: readonly EntryRow[] }) {
  const { locale, t } = useI18n();
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  const costs = costsOf(entries);
  const spent = costs.reduce((sum, [, minor]) => sum + minor, 0);
  // It never came to be a sale, or stopped being one: all there is left is what it cost.
  const isLost = order.state === 'returned' || order.state === 'cancelled';
  const left = order.amount_minor - spent;
  return (
    <>
      <h3>{t('order.costs')}</h3>
      {costs.length === 0 ? <p className="muted">{t('order.costs.none')}</p> : (
        <table className="parts">
          <tbody>
            {costs.map(([type, minor]) => <tr key={type}><th scope="row">{t(`type.${type}`)}</th><td>{pesos(-minor)}</td></tr>)}
            <tr>
              <th scope="row"><strong>{t(SETTLED[order.state])}</strong> <span className="muted small">{t('order.leaves.ads')}</span></th>
              <td><strong className={isLost || left < 0 ? 'neg' : ''}>{pesos(isLost ? spent : left)}</strong></td>
            </tr>
          </tbody>
        </table>
      )}
    </>
  );
}

/** Right after an order comes back is when its cost is at hand. */
function ReturnCost({ order, day, onDone }: { order: OrderRow; day: string; onDone: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const { busy, error, run } = useTask<MessageKey>();
  const [id] = useState(() => crypto.randomUUID());
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    const amount = parseAmount(text, 'COP', locale) ?? 0;
    setProblem(amount === 0 ? amountProblem(text, 'COP', i18n) : null);
    if (amount === 0) {
      input.current?.focus();
      return;
    }
    void run(async () => {
      const failure = await write({ p_id: id, p_type: 'return_shipping', p_day: day, p_amount: amount, p_currency: 'COP', p_order: order.id });
      if (failure === null) onDone();
      return failure;
    });
  };
  return (
    <form className="form" noValidate onSubmit={submit}>
      <Field ref={input} label={t('back.cost')} className="big" name="amount" inputMode="decimal" autoComplete="off" value={text} error={problem}
        onChange={({ target }) => { setText(target.value); setProblem(null); }} />
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" aria-disabled={busy}>{t('back.save')}</button>
        <button type="button" className="btn" onClick={onDone}>{t('back.none')}</button>
      </div>
    </form>
  );
}

/** One order: where it is, what it cost, and everything that can be done with it. */
export function OrderSheet({ order, nameOf, move, onClose }: { order: OrderRow; nameOf: (product: string) => string; move: Move; onClose: () => void }) {
  const { locale, t } = useI18n();
  const product = nameOf(order.product_id);
  const { data: entries } = useOrderEntries([order.id]);
  const { data: parts = [], isPending: isAlone } = useParts(order);
  const parcel = parts.filter((other) => isSameParcel(order, other));
  const { data: entriesOfRest } = useOrderEntries(order.returned_on === null ? [] : parcel.map(({ id }) => id));
  const { data: campaigns = [] } = useCampaigns();
  const from = campaigns.find(({ id }) => id === order.campaign_id)?.ads.find(({ number }) => number === order.ad_number);
  const { busy, error, run } = useTask<MessageKey>();
  const today = dayOf(new Date());
  const [day, setDay] = useState(today);
  const [problem, setProblem] = useState<string | null>(null);
  const [doing, setDoing] = useState<'cost' | 'change' | null>(null);
  const back = () => { setDoing(null); };

  if (doing === 'cost') {
    return <Sheet title={t('order.cost.add')} onClose={onClose}><EntryForm start={{ order_id: order.id, product_id: order.product_id }} onSaved={back} /></Sheet>;
  }
  if (doing === 'change') return <Sheet title={t('order.change')} onClose={onClose}><OrderForm order={order} onSaved={back} /></Sheet>;

  const change = (state: OrderState) => {
    const from = sinceDay(order);
    const wrong = day < from || day > today;
    setProblem(wrong ? t('order.day.wrong', { day: dayName(from, locale) }) : null);
    if (!wrong) void run(() => move(order, state, day));
  };
  const previous = stepBack(order);
  const next = NEXT[order.state];
  const number = numberOf(order);
  const open = order.state === 'placed' || order.state === 'shipped';
  // A parcel comes back once, whatever it brings. While the rest isn't known, it isn't asked.
  const ofParcel = order.shop_number === null || (!isAlone && parcel.length === 0) ? [] : entriesOfRest;
  const asksReturn = order.returned_on !== null && entries !== undefined && ofParcel !== undefined && !costsOf([...entries, ...ofParcel]).some(([type]) => type === 'return_shipping');
  return (
    <Sheet title={order.state === 'returned' ? t('back.title') : product} onClose={onClose}>
      {order.state === 'returned' && <p>{t('back.what')}</p>}
      <div className="row">
        <p className="muted long">
          {order.state === 'returned' && `${product}. `}{t(order.units === 1 ? 'order.units.one' : 'order.units.other', { n: order.units })}{number !== null && `. ${t('order.number', { number })}`}{order.note !== null && `. ${order.note}`}
        </p>
        <strong className="num">{formatMoney({ minor: order.amount_minor, currency: 'COP' }, locale)}</strong>
      </div>
      {from !== undefined && <p>{t('order.ad.from', { n: from.number, ad: t(`camp.angle.${from.angle}`) })}</p>}
      {asksReturn && order.returned_on !== null && <ReturnCost order={order} day={order.returned_on} onDone={onClose} />}
      {parts.length > 1 && <OtherParts parts={parts} parcel={parcel} nameOf={nameOf} />}
      <Steps order={order} />
      {next.length > 0 && (
        <div className="form">
          <Field label={t('form.day')} type="date" min={sinceDay(order)} max={today} value={day} error={problem} onChange={({ target }) => { setDay(target.value); setProblem(null); }} />
          <div className="actions">
            {next.map((state, index) => (
              <button key={state} type="button" className={`btn ${index === 0 ? 'primary' : ''}`} aria-disabled={busy} onClick={() => { change(state); }}>
                <Icon name={ICON[state]} />{t(`order.do.${state}`)}
              </button>
            ))}
          </div>
        </div>
      )}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      {entries !== undefined && <Costs order={order} entries={entries} />}
      <div className="actions">
        <button type="button" className="btn" onClick={() => { setDoing('cost'); }}><Icon name="plus" />{t('order.cost.add')}</button>
        <button type="button" className="btn quiet" onClick={() => { setDoing('change'); }}>{t('order.change')}</button>
        {open && <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { change('cancelled'); }}>{t('order.do.cancelled')}</button>}
        {previous !== null && (
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { void run(() => move(order, previous.state, previous.day)); }}>{t(`order.undo.${previous.state}`)}</button>
        )}
      </div>
    </Sheet>
  );
}
