import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { OrderRow } from './useOrders.ts';

/** What can happen next, the most likely first. Cancelling is apart. */
export const NEXT: Record<OrderState, readonly ('shipped' | 'delivered' | 'returned')[]> = {
  placed: ['shipped', 'delivered'], shipped: ['delivered', 'returned'], delivered: ['returned'], returned: [], cancelled: [],
};

/** The day it got to where it is. */
export const sinceDay = (order: OrderRow): string =>
  ({ placed: null, shipped: order.shipped_on, delivered: order.delivered_on, returned: order.returned_on, cancelled: order.cancelled_on })[order.state] ?? order.placed_on;

export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

/** Longer than this on its way, and it has probably arrived or come back. */
const EXPECTED_DAYS = 5;
export const isLate = (order: OrderRow, today: string) => order.state === 'shipped' && daysBetween(sinceDay(order), today) > EXPECTED_DAYS;

/** Where it was before the last change, for undoing a mistake. */
export function stepBack({ state, placed_on, shipped_on, delivered_on }: OrderRow): { state: 'placed' | 'shipped' | 'delivered'; day: string } | null {
  if (state === 'placed') return null;
  if (state === 'returned' && delivered_on !== null) return { state: 'delivered', day: delivered_on };
  if (state !== 'shipped' && shipped_on !== null) return { state: 'shipped', day: shipped_on };
  return { state: 'placed', day: placed_on };
}
