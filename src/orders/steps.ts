import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { OrderRow } from './useOrders.ts';

export { daysBetween } from '../../supabase/functions/_shared/days.ts';
export { isLate, sinceDay } from '../../supabase/functions/_shared/known.ts';

/** What can happen next, the most likely first. Cancelling is apart. */
export const NEXT: Record<OrderState, readonly ('shipped' | 'delivered' | 'returned')[]> = {
  placed: ['shipped', 'delivered'], shipped: ['delivered', 'returned'], delivered: ['returned'], returned: [], cancelled: [],
};

/** The number to look for it by, in the shop or where the supplier has it. */
export const numberOf = ({ shop_number, supplier_number }: OrderRow) => shop_number ?? supplier_number;

/** If two orders are products of one parcel: the same sale of a shop, in the same place on the same days. `set_order_state` moves them together by this rule. */
export const isSameParcel = (one: OrderRow, other: OrderRow) => one.id !== other.id && one.shop_number !== null
  && (['shop_number', 'state', 'placed_on', 'shipped_on', 'delivered_on', 'returned_on', 'cancelled_on'] as const).every((key) => one[key] === other[key]);

/** Where it was before the last change, for undoing a mistake. */
export function stepBack({ state, placed_on, shipped_on, delivered_on }: OrderRow): { state: 'placed' | 'shipped' | 'delivered'; day: string } | null {
  if (state === 'placed') return null;
  if (state === 'returned' && delivered_on !== null) return { state: 'delivered', day: delivered_on };
  if (state !== 'shipped' && shipped_on !== null) return { state: 'shipped', day: shipped_on };
  return { state: 'placed', day: placed_on };
}
