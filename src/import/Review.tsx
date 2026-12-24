import { type ReactNode, useId, useState } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { useOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { useTask } from '../ui/useTask.ts';
import type { Understood } from './ColumnsForm.tsx';
import { type ImportExpense, type ImportOrder, productLike, sortOut } from './rows.ts';
import { simple } from './table.ts';
import { type Brought, type Rows, useBring, type WithId } from './useBring.ts';

const STATES = new Map<OrderState, MessageKey>([['delivered', 'orders.done.delivered'], ['returned', 'orders.done.returned'], ['shipped', 'orders.shipped'], ['placed', 'orders.placed'], ['cancelled', 'orders.done.cancelled']]);
/** The rest is said with a number: a longer list isn't read, and the file has to be corrected anyway. */
const MOST_PROBLEMS = 50;

interface Props { understood: Understood; onDone: (brought: Brought) => void; onLeave: () => void }
type Sorted<T> = ReturnType<typeof sortOut<T & { id: string; state: OrderState; like: string }>>;

/** The days a file is about. Its rows may come in any order. */
function periodOf(rows: readonly { day: string }[]) {
  const days = rows.map(({ day }) => day).sort();
  return { from: days[0] ?? '', to: days.at(-1) ?? '' };
}

/** The same for every kind: what is new, what isn't, and the button that brings it. */
function Cards<T extends WithId<ImportOrder> | WithId<ImportExpense>>({ understood, sorted, batchOf, onDone, onLeave, children }: Props & {
  sorted: Sorted<T>; batchOf: (rows: readonly T[]) => Rows; children?: (rows: readonly T[]) => ReactNode;
}) {
  const { locale, t } = useI18n();
  const name = useId();
  const bring = useBring();
  const { data: products = [] } = useProducts();
  const { busy, error, run } = useTask<MessageKey>();
  const [areOthers, setAreOthers] = useState(false);
  const [progress, setProgress] = useState(0);
  const [entered, setEntered] = useState<{ n: number; total: number } | null>(null);

  const { total, picks, problems, repeated, skipped, batch: { kind } } = understood;
  const { moved, had, alike } = sorted;
  const fresh = areOthers ? [...sorted.fresh, ...alike] : sorted.fresh;
  const rows = [...fresh, ...moved];
  const others = total - sorted.fresh.length;
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  const plural = (n: number) => (n === 1 ? 'one' as const : 'other' as const);
  const created = [...new Set(fresh.map(({ product }) => simple(product)))].flatMap((word) => { const typed = picks.get(word)?.name?.trim(); return typed == null || productLike(typed, products)?.isSame === true ? [] : [typed]; });

  const go = () => {
    void run(async () => {
      setEntered(null);
      setProgress(0);
      const brought = await bring(batchOf(rows), picks, setProgress);
      if (brought.failure === null) onDone(brought);
      else if (brought.saved + brought.moved > 0) setEntered({ n: brought.saved + brought.moved, total: rows.length });
      return brought.failure;
    });
  };
  const group = (n: number, title: 'moved' | 'had' | 'alike' | 'repeated' | 'skipped' | 'problems', body: ReactNode) => n > 0 && <li><h3>{t(`import.${title}.${plural(n)}`, { n })}</h3>{body}</li>;
  return (
    <div className="pairs">
      <section className="card bleed">
        <h2>{t(rows.length === 0 ? 'import.nothing' : `import.fresh.${kind}`)}</h2>
        {rows.length > 0 && <p className="hero num">{fresh.length}</p>}
        <p>
          {fresh.length > 0 ? t(`import.sum.${plural(total)}`, { n: total, sum: formatMoney({ minor: fresh.reduce((sum, { amount }) => sum + amount, 0), currency: 'COP' }, locale) })
            : had.length === total ? t(`import.nothing.${kind}.${plural(total)}`, { n: total }) : t(`import.nothing.why.${plural(total)}`, { n: total })}
        </p>
        {children?.(rows)}
        {created.length > 0 && <p>{t(`import.creates.${plural(created.length)}`, { n: created.length, names: new Intl.ListFormat(REGION[locale]).format(created) })}</p>}
        {busy && progress > 0 && <p className="muted" role="status">{t('import.progress', { n: progress, total: rows.length })}</p>}
        {error !== null && <p className="neg" role="alert">{entered === null ? t(error) : t('import.partial', { ...entered })}</p>}
        <div className="actions">
          {rows.length > 0 && <button type="button" className="btn primary" aria-disabled={busy} onClick={go}>{fresh.length > 0 ? t(`import.bring.${kind}.${plural(fresh.length)}`, { n: fresh.length }) : t(`import.update.${plural(moved.length)}`, { n: moved.length })}</button>}
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { if (!busy) onLeave(); }}>{t('import.none')}</button>
        </div>
      </section>
      {others > 0 && had.length < total && (
        <section className="card">
          <h2>{t(`import.others.${plural(others)}`, { n: others })}</h2>
          <ul className="list">
            {group(moved.length, 'moved', <p>{t('import.moved.why')}</p>)}
            {group(had.length, 'had', <p>{t('import.had.why')}</p>)}
            {group(alike.length, 'alike', (
              <>
                <p>{t(`import.alike.${kind}`)}</p>
                <table className="parts"><tbody>{alike.slice(0, MOST_PROBLEMS).map(({ id, at, product, amount }) => <tr key={id}><th scope="row">{t('import.problems.row', { n: at })}{product !== '' && `: ${product}`}</th><td>{pesos(amount)}</td></tr>)}</tbody></table>
                <fieldset>
                  <legend>{t('import.alike.ask')}</legend>
                  <div className="pick">
                    <label><input type="radio" name={name} checked={!areOthers} onChange={() => { setAreOthers(false); }} />{t(`import.alike.same.${plural(alike.length)}`)}</label>
                    <label><input type="radio" name={name} checked={areOthers} onChange={() => { setAreOthers(true); }} />{t(`import.alike.new.${plural(alike.length)}`)}</label>
                  </div>
                </fieldset>
              </>
            ))}
            {group(repeated, 'repeated', <p>{t('import.repeated.why')}</p>)}
            {group(skipped, 'skipped', <p>{t('import.skipped.why')}</p>)}
            {group(problems.length, 'problems', (
              <>
                <table className="parts"><tbody>{problems.slice(0, MOST_PROBLEMS).map(({ at, what }) => <tr key={at}><th scope="row"><span className="num">{t('import.problems.row', { n: at })}</span></th><td>{t(what)}</td></tr>)}</tbody></table>
                {problems.length > MOST_PROBLEMS && <p>{t('import.problems.more', { n: problems.length - MOST_PROBLEMS })}</p>}
                <p className="muted small">{t('import.problems.why')}</p>
              </>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

function Orders({ rows, ...props }: Props & { rows: readonly WithId<ImportOrder>[] }) {
  const { locale, t } = useI18n();
  const query = useOrders(periodOf(rows));
  const { picks } = props.understood;
  if (query.data === undefined) return <DataNotice query={query} />;
  const sorted = sortOut(
    rows.map((row) => ({ ...row, like: [picks.get(simple(row.product))?.id, row.day, row.amount].join() })),
    query.data.map(({ id, state, product_id, placed_on, amount_minor }) => ({ id, state, like: [product_id, placed_on, amount_minor].join() })),
  );
  return (
    <>
      <DataNotice query={query} />
      <Cards {...props} sorted={sorted} batchOf={(chosen) => ({ kind: 'orders', rows: chosen })}>
        {(chosen) => {
          const shipping = chosen.reduce((sum, row) => sum + (row.shipping ?? 0), 0);
          const ended = chosen.filter(({ state }) => state === 'delivered' || state === 'returned');
          const unknown = ended.filter(({ knowsDay }) => !knowsDay).length;
          return chosen.length > 0 && (
            <>
              <table className="parts">
                <tbody>
                  {[...STATES].map(([state, label]) => ({ state, label, n: chosen.filter((row) => row.state === state).length })).filter(({ n }) => n > 0)
                    .map(({ state, label, n }) => <tr key={state}><th scope="row">{t(label)}</th><td><span className="num">{n}</span></td></tr>)}
                  {shipping > 0 && <tr><th scope="row">{t('import.shipping.sum')}</th><td><span className="num">{formatMoney({ minor: shipping, currency: 'COP' }, locale)}</span></td></tr>}
                </tbody>
              </table>
              {unknown > 0 && <p className="muted small">{unknown === ended.length ? t('import.noday') : t(unknown === 1 ? 'import.noday.some.one' : 'import.noday.some.other', { n: unknown })}</p>}
            </>
          );
        }}
      </Cards>
    </>
  );
}

function Expenses({ rows, ...props }: Props & { rows: readonly WithId<ImportExpense>[] }) {
  const query = useEntries(periodOf(rows));
  if (query.data === undefined) return <DataNotice query={query} />;
  const cancelled = new Set(query.data.map(({ reverses }) => reverses));
  const sorted = sortOut(
    // An expense has no states: the one in the file and the one saved are always the same.
    rows.map((row) => ({ ...row, state: 'placed' as const, like: [row.type, row.day, row.amount].join() })),
    // One that was cancelled is still recognized by its id, but a new one that looks like it is a new one.
    query.data.map(({ id, type, day, main_minor, reverses }) => ({ id, state: 'placed' as const, like: reverses !== null || cancelled.has(id) ? '' : [type, day, main_minor].join() })),
  );
  return (
    <>
      <DataNotice query={query} />
      <Cards {...props} sorted={sorted} batchOf={(chosen) => ({ kind: 'expenses', rows: chosen })} />
    </>
  );
}

/** What bringing the file will do, before doing it. */
export function Review(props: Props) {
  const { batch } = props.understood;
  if (batch.rows.length === 0) return <Cards {...props} sorted={{ fresh: [], moved: [], had: [], alike: [] }} batchOf={() => batch} />;
  return batch.kind === 'orders' ? <Orders {...props} rows={batch.rows} /> : <Expenses {...props} rows={batch.rows} />;
}
