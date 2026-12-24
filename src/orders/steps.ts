import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { OrderRow } from './useOrders.ts';

export { daysBetween } from '../../supabase/functions/_shared/days.ts';
export { isLate, sinceDay } from '../../supabase/functions/_shared/known.ts';

/** What can happen next, the most likely first. Cancelling is apart. */
export const NEXT: Record<OrderState, readonly ('shipped' | 'delivered' | 'returned')[]> = {
  placed: ['shipped', 'delivered'], shipped: ['delivered', 'returned'], delivered: ['returned'], returned: [], cancelled: [],
};

/** Where it was before the last change, for undoing a mistake. */
export function stepBack({ state, placed_on, shipped_on, delivered_on }: OrderRow): { state: 'placed' | 'shipped' | 'delivered'; day: string } | null {
  if (state === 'placed') return null;
  if (state === 'returned' && delivered_on !== null) return { state: 'delivered', day: delivered_on };
  if (state !== 'shipped' && shipped_on !== null) return { state: 'shipped', day: shipped_on };
  return { state: 'placed', day: placed_on };
}
