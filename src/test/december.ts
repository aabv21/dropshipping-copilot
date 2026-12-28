import type { EntryRow } from '../ledger/useEntries.ts';
import type { OrderRow } from '../orders/useOrders.ts';
import { entryRow, orderRow } from './server.ts';

const repeat = <T>(count: number, make: (index: number) => T) => Array.from({ length: count }, (_, index) => make(index));

export const BRUSH = { id: 'p-brush', name: 'Cepillo de vapor' };
export const CABLES = { id: 'p-cables', name: 'Organizador de cables' };

/** The December of the approved screens: 33 orders, of which 20 arrived, 7 came back and 6 are on their way. Four of those left long ago. */
export function december(): { orders: OrderRow[]; entries: EntryRow[] } {
  const arrived = repeat(20, (index) => orderRow({ state: 'delivered', placed_on: index < 4 ? '2026-12-02' : '2026-12-03', shipped_on: '2026-12-04', delivered_on: '2026-12-07' }));
  return {
    orders: [
      ...arrived,
      ...repeat(7, () => orderRow({ state: 'returned', placed_on: '2026-12-03', shipped_on: '2026-12-04', returned_on: '2026-12-10' })),
      ...repeat(4, () => orderRow({ state: 'shipped', placed_on: '2026-12-14', shipped_on: '2026-12-15' })),
      ...repeat(2, () => orderRow({ state: 'shipped', placed_on: '2026-12-20', shipped_on: '2026-12-21' })),
    ],
    entries: [
      ...arrived.map(({ id }) => entryRow({ type: 'sale', day: '2026-12-07', amount_minor: 89_900, product_id: BRUSH.id, order_id: id })),
      entryRow({ type: 'product_cost', day: '2026-12-08', amount_minor: 560_000, product_id: BRUSH.id }),
      entryRow({ type: 'shipping', day: '2026-12-08', amount_minor: 387_000, product_id: BRUSH.id }),
      entryRow({ type: 'payment_fee', day: '2026-12-08', amount_minor: 72_000, product_id: BRUSH.id }),
      entryRow({ day: '2026-12-15', amount_minor: 370_000, product_id: BRUSH.id }),
      entryRow({ day: '2026-12-22', amount_minor: 96_000, product_id: CABLES.id }),
    ],
  };
}
