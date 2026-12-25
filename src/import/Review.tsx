import { type ReactNode, useId, useState } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { useOrders } from '../orders/useOrders.ts';
import { type Product, useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { useTask } from '../ui/useTask.ts';
import type { Understood } from './ColumnsForm.tsx';
import { MOST_PROBLEMS, Problems } from './Problems.tsx';
import { AdsReview } from './AdsReview.tsx';
import { type Done, doneOf, type ImportExpense, type ImportOrder, productLike, sortOut } from './rows.ts';
import { simple } from './table.ts';
import { type Brought, type Rows, salesOf, useBring, useLook, type WithId } from './useBring.ts';

const STATES = new Map<OrderState, MessageKey>([['delivered', 'orders.done.delivered'], ['returned', 'orders.done.returned'], ['shipped', 'orders.shipped'], ['placed', 'orders.placed'], ['cancelled', 'orders.done.cancelled']]);

interface Props { understood: Omit<Understood, 'batch'> & { batch: Rows }; onDone: (brought: Brought) => void; onLeave: () => void }
/** An order, or an expense. `product` and `at` are the ones of its first row. */
interface One { id: string; at: number; product: string; amount: number; done: Done; likes: readonly string[] }
interface Sale extends One { state: OrderState; knowsDay: boolean; rows: readonly WithId<ImportOrder>[]; /** What is written of its shipping. */ shipping: number }

/** The days a file is about. Its rows may come in any order. */
function periodOf(rows: readonly { day: string }[]) {
  const days = rows.map(({ day }) => day).sort();
  return { from: days[0] ?? '', to: days.at(-1) ?? '' };
}

/** The same for every kind: what is new, what isn't, and the button that brings it. */
function Cards<T extends One>({ understood, sorted, batchOf, onDone, onLeave, isOver, children }: Props & {
  sorted: ReturnType<typeof sortOut<T>>; batchOf: (chosen: readonly T[]) => Rows; /** Whether one of them is of something that already ended. */ isOver?: (one: T) => boolean; children?: (chosen: readonly T[]) => ReactNode;
}) {
  const { locale, t } = useI18n();
  const name = useId();
  const bring = useBring();
  const { data: products = [] } = useProducts();
  const { busy, error, run } = useTask<MessageKey>();
  const [areOthers, setAreOthers] = useState(false);
  const [progress, setProgress] = useState(0);
  const [entered, setEntered] = useState<{ n: number; total: number } | null>(null);

  const { total, picks, problems, repeated, skipped, foreign = 0, several = 0, batch: { kind } } = understood;
  const { moved, had, stays, alike } = sorted;
  const fresh = areOthers ? [...sorted.fresh, ...alike] : sorted.fresh;
  const chosen = [...fresh, ...moved];
  // With nothing new, what changed is what the file is for: how the sales that were already here ended.
  const isUpdate = fresh.length === 0 && moved.length > 0;
  const main = isUpdate ? moved : fresh;
  const others = total - (isUpdate ? moved : sorted.fresh).length;
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  const plural = (n: number) => (n === 1 ? 'one' as const : 'other' as const);
  const created = [...new Set(batchOf(fresh).rows.map(({ product }) => simple(product)))].flatMap((word) => { const typed = picks.get(word)?.name?.trim(); return typed == null || productLike(typed, products)?.isSame === true ? [] : [typed]; });

  const go = () => {
    void run(async () => {
      setEntered(null);
      setProgress(0);
      const brought = await bring(batchOf(chosen), picks, setProgress);
      if (brought.failure === null) onDone(brought);
      else if (brought.saved + brought.moved > 0) setEntered({ n: brought.saved + brought.moved, total: chosen.length });
      return brought.failure;
    });
  };
  const group = (n: number, title: 'moved' | 'had' | 'stays' | 'foreign' | 'alike' | 'repeated' | 'skipped' | 'problems', body: ReactNode) => n > 0 && <li><h3>{t(`import.${title}.${plural(n)}`, { n })}</h3>{body}</li>;
  return (
    <div className="pairs">
      <section className="card bleed">
        <h2>{t(chosen.length === 0 ? 'import.nothing' : isUpdate ? (isOver !== undefined && moved.every(isOver) ? 'import.fresh.ended' : 'import.fresh.moved') : `import.fresh.${kind}`)}</h2>
        {chosen.length > 0 && <p className="hero num">{main.length}</p>}
        <p>
          {isUpdate ? t(`import.sum.moved.${plural(total)}`, { n: total })
            : fresh.length > 0 ? t(`import.sum.${plural(total)}`, { n: total, sum: formatMoney({ minor: fresh.reduce((sum, { amount }) => sum + amount, 0), currency: 'COP' }, locale) })
              : had.length === total ? t(`import.nothing.${kind}.${plural(total)}`, { n: total }) : t(`import.nothing.why.${plural(total)}`, { n: total })}
        </p>
        {children?.(chosen)}
        {created.length > 0 && <p>{t(`import.creates.${plural(created.length)}`, { n: created.length, names: new Intl.ListFormat(REGION[locale]).format(created) })}</p>}
        {several > 0 && <p>{t(`import.several.${plural(several)}`, { n: several })}</p>}
        {busy && progress > 0 && <p className="muted" role="status">{t('import.progress', { n: progress, total: batchOf(chosen).rows.length })}</p>}
        {error !== null && <p className="neg" role="alert">{entered === null ? t(error) : t('import.partial', { ...entered })}</p>}
        <div className="actions">
          {chosen.length > 0 && <button type="button" className="btn primary" aria-disabled={busy} onClick={go}>{isUpdate ? t(`import.update.${plural(moved.length)}`, { n: moved.length }) : t(`import.bring.${kind}.${plural(fresh.length)}`, { n: fresh.length })}</button>}
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { if (!busy) onLeave(); }}>{t('import.none')}</button>
        </div>
      </section>
      {others > 0 && had.length < total && (
        <section className="card">
          <h2>{t(`import.others.${plural(others)}`, { n: others })}</h2>
          <ul className="list">
            {group(isUpdate ? 0 : moved.length, 'moved', <p>{t('import.moved.why')}</p>)}
            {group(had.length, 'had', <p>{t('import.had.why')}</p>)}
            {group(stays.length, 'stays', <p>{t(`import.stays.why.${plural(stays.length)}`)}</p>)}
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
            {group(foreign, 'foreign', <p>{t('import.foreign.why')}</p>)}
            {group(repeated, 'repeated', <p>{t('import.repeated.why')}</p>)}
            {group(skipped, 'skipped', <p>{t('import.skipped.why')}</p>)}
            {group(problems.length, 'problems', <Problems problems={problems} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

function Orders({ batch, products, ...props }: Props & { batch: Extract<Rows, { kind: 'orders' }>; products: readonly Product[] }) {
  const { locale, t } = useI18n();
  const query = useOrders(periodOf(batch.rows));
  const { picks } = props.understood;
  const look = useLook(batch, picks, products);
  if (query.data === undefined) return <DataNotice query={query} />;
  if (look.data === undefined) return <>{look.isFetching && <p className="muted" role="status">{t('import.looking')}</p>}<DataNotice query={look} /></>;
  const answers = new Map(look.data.map((one) => [one.id, one]));
  const ids = new Set(batch.rows.map(({ id }) => id));
  const like = (product: string | undefined, day: string, amount: number, hasNumber: boolean) => [product, day, amount, hasNumber].join();
  const sales = salesOf(batch).flatMap((rows): Sale[] => {
    const [first] = rows;
    const amount = rows.reduce((sum, row) => sum + row.amount, 0);
    const told = rows.flatMap(({ id }) => answers.get(id) ?? []);
    return first === undefined ? [] : [{
      ...first, amount, rows, done: doneOf(told.map(({ done }) => done)), shipping: told.reduce((sum, { shipping }) => sum + (shipping ?? 0), 0),
      // By hand it may be there as one of its products or as all of it. With two different numbers they are two sales.
      likes: rows.flatMap(({ product, day, number, amount: part }) => [part, amount].flatMap((sum) => (number === null ? [false, true] : [false]).map((hasNumber) => like(picks.get(simple(product))?.id, day, sum, hasNumber)))),
    }];
  });
  const sorted = sortOut(sales, query.data.filter(({ id }) => !ids.has(id)).map(({ product_id, placed_on, amount_minor, shop_number }) => like(product_id, placed_on, amount_minor, shop_number !== null)));
  return (
    <>
      <DataNotice query={query} />
      <Cards {...props} sorted={sorted} batchOf={(chosen) => ({ ...batch, rows: chosen.flatMap(({ rows }) => rows) })} isOver={({ state }) => state === 'delivered' || state === 'returned'}>
        {(chosen) => {
          const shipping = chosen.reduce((sum, sale) => sum + sale.shipping, 0);
          const ended = chosen.filter(({ state }) => state === 'delivered' || state === 'returned');
          const unknown = ended.filter(({ knowsDay }) => !knowsDay).length;
          return chosen.length > 0 && (
            <>
              <table className="parts">
                <tbody>
                  {[...STATES].map(([state, label]) => ({ state, label, n: chosen.filter((sale) => sale.state === state).length })).filter(({ n }) => n > 0)
                    .map(({ state, label, n }) => <tr key={state}><th scope="row">{t(label)}</th><td><span className="num">{n}</span></td></tr>)}
                  {shipping > 0 && <tr><th scope="row">{t('import.shipping.sum')}</th><td><span className="num">{formatMoney({ minor: shipping, currency: 'COP' }, locale)}</span></td></tr>}
                </tbody>
              </table>
              {batch.isShop && <p className="muted small">{t('import.shop.arrived')}</p>}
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
  // One that was cancelled is still recognized by its id, but a new one that looks like it is a new one.
  const [saved, ids] = [new Set(query.data.map(({ id }) => id)), new Set(rows.map(({ id }) => id))];
  const sorted = sortOut(
    rows.map((row) => ({ ...row, done: saved.has(row.id) ? 'kept' as const : 'saved' as const, likes: [[row.type, row.day, row.amount].join()] })),
    query.data.filter(({ id, reverses }) => !ids.has(id) && reverses === null && !cancelled.has(id)).map(({ type, day, main_minor }) => [type, day, main_minor].join()),
  );
  return (
    <>
      <DataNotice query={query} />
      <Cards {...props} sorted={sorted} batchOf={(chosen) => ({ kind: 'expenses', rows: chosen })} />
    </>
  );
}

/** What bringing the file will do, before doing it. */
export function Review({ understood, ...rest }: Omit<Props, 'understood'> & { understood: Understood }) {
  const { batch } = understood;
  const products = useProducts();
  if (batch.kind === 'ads') return <AdsReview rows={batch.rows} problems={understood.problems} {...rest} />;
  const props = { ...rest, understood: { ...understood, batch } };
  if (batch.rows.length === 0) return <Cards {...props} sorted={{ fresh: [], moved: [], had: [], stays: [], alike: [] }} batchOf={() => batch} />;
  if (batch.kind === 'expenses') return <Expenses {...props} rows={batch.rows} />;
  return products.data === undefined ? <DataNotice query={products} /> : <Orders {...props} batch={batch} products={products.data} />;
}
