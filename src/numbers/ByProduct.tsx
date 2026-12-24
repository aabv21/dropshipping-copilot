import { kpis, type Period } from '../../supabase/functions/_shared/kpis.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import type { EntryRow } from '../ledger/useEntries.ts';
import type { OrderRow } from '../orders/useOrders.ts';

/** The figures of each product, and of what belongs to none, so that they add up to the total. The one that leaves most goes first. */
export function productsOf(period: Period, entries: readonly EntryRow[], orders: readonly OrderRow[]) {
  const inPeriod = entries.filter(({ day }) => day >= period.from && day <= period.to);
  return [...new Set([...inPeriod, ...orders].map(({ product_id }) => product_id))]
    .map((id) => {
      const own = <T extends { product_id: string | null }>(rows: readonly T[]) => rows.filter(({ product_id }) => product_id === id);
      return { id, ...kpis({ entries: own(inPeriod), orders: own(orders), time: [], period }) };
    })
    .sort((a, b) => b.kept - a.kept);
}

export function ByProduct({ period, entries, orders, names }: { period: Period; entries: readonly EntryRow[]; orders: readonly OrderRow[]; names: ReadonlyMap<string, string> }) {
  const { locale, t } = useI18n();
  const products = productsOf(period, entries, orders);
  if (products.length === 0) return null;
  const largest = Math.max(1, ...products.map(({ kept }) => Math.abs(kept)));
  return (
    <section className="card">
      <h2>{t('by.title')}</h2>
      <ul className="list">
        {products.map(({ id, kept, placed, delivered }) => (
          <li key={id}>
            <div className="row">
              <strong className="long">{id === null ? t('by.none') : names.get(id) ?? t('by.unknown')}</strong>
              <strong className={`num ${kept < 0 ? 'neg' : ''}`}>{formatMoney({ minor: kept, currency: 'COP' }, locale)}</strong>
            </div>
            <div className="bar" aria-hidden="true"><span data-part={kept < 0 ? 'lost' : 'kept'} style={{ width: `${String((Math.abs(kept) / largest) * 100)}%` }} /></div>
            <p className="muted small">
              {id === null ? t('by.none.what') : placed === 0 ? t('by.noorders') : t(placed === 1 ? 'by.orders.one' : 'by.orders.other', { n: placed, delivered })}
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}
