import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { dayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import { type OrderRow, useOrder } from '../orders/useOrders.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { type SaleRow, type ShopProductRow, useAnswer } from './useSales.ts';

const STATE = { placed: 'orders.placed', shipped: 'orders.shipped', delivered: 'order.step.delivered', returned: 'order.step.returned', cancelled: 'order.step.cancelled' } as const;

function Twin({ title, products, day, minor, state, more }: { title: string; products: string; minor: number; more: string | null } & Pick<SaleRow, 'day' | 'state'>) {
  const i18n = useI18n();
  return (
    <div>
      <h3>{title}</h3>
      <p className="long">{products}</p>
      <p>{dayName(day, i18n.locale)}</p>
      <p className="num">{pesos(minor, i18n)}</p>
      <p className="muted small">{i18n.t(STATE[state])}</p>
      {more !== null && <p className="muted small long">{more}</p>}
    </div>
  );
}

/** What the order written by hand looks like in the shop: one of its products, or all of it. */
function theirs({ lines }: SaleRow, products: readonly ShopProductRow[], like: OrderRow) {
  const known = new Map(products.map(({ shop_product: product, product_id: id }) => [product, id]));
  const sum = (some: typeof lines) => some.reduce((total, { amount }) => total + amount, 0);
  const alike = lines.filter(({ product }) => known.get(product) === like.product_id);
  // The price may not be the same, so it is the one that is closer.
  const far = (some: typeof lines) => Math.abs(sum(some) - like.amount_minor);
  const isPart = alike.length < lines.length && far(alike) < far(lines);
  const about = isPart ? alike : lines;
  return { about: about.map(({ product, title }) => ({ id: known.get(product) ?? null, title })), minor: sum(about), whole: isPart ? sum(lines) : null };
}

/** The same sale told twice, one beside the other. Whoever wrote it is the only one who knows. */
export function SameSale({ sale, products, nameOf, onAnswered, onClose }: { sale: SaleRow; products: readonly ShopProductRow[]; nameOf: (product: string) => string; onAnswered: (isSame: boolean) => void; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const query = useOrder(sale.like_order ?? '', sale.like_order !== null);
  const { data: like } = query;
  const { tellSame } = useAnswer();
  const { busy, error, run } = useTask<MessageKey>();
  const answer = (isSame: boolean) => run(async () => {
    const failure = await tellSame(sale.shop_order, isSame);
    if (failure === null) {
      onAnswered(isSame);
      onClose();
    }
    return failure;
  });
  if (like === undefined || like === null) return <Sheet title={t('waits.same.title')} onClose={onClose}><DataNotice query={query} /></Sheet>;
  const { about, minor, whole } = theirs(sale, products, like);
  return (
    <Sheet title={t('waits.same.title')} onClose={onClose}>
      <p>{t('waits.same.why')}</p>
      <div className="twins">
        <Twin title={t('waits.same.yours')} products={nameOf(like.product_id)} day={like.placed_on} minor={like.amount_minor} state={like.state} more={like.note} />
        <Twin title={`Shopify #${sale.name}`} products={new Intl.ListFormat(REGION[locale]).format(new Set(about.map(({ id, title }) => (id === null ? title : nameOf(id)))))} day={sale.day} minor={minor} state={sale.state} more={whole === null ? null : t('waits.same.part', { amount: pesos(whole, i18n) })} />
      </div>
      {minor !== like.amount_minor && <p>{t('waits.same.price', { amount: pesos(minor, i18n) })}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { void answer(true); }}>{t('waits.same.yes')}</button>
        <button type="button" className="btn" aria-disabled={busy} onClick={() => { void answer(false); }}>{t('waits.same.no')}</button>
      </div>
      <p className="muted small">{t('waits.same.keeps')}</p>
    </Sheet>
  );
}
