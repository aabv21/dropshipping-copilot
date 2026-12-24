import type { UseQueryResult } from '@tanstack/react-query';

import { ENOUGH_ORDERS, kpis } from '../../supabase/functions/_shared/kpis.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { aroundMonth } from '../numbers/period.ts';
import { useOrders } from '../orders/useOrders.ts';

/** Of every 100 orders, how many arrive, and what ads cost for each one placed. Null while there isn't enough to know. */
export interface Own { arrives: number | null; ads: number | null }

/** Nothing else will come: it was read, it failed, or there is no connection. */
const isSettled = ({ isPending, fetchStatus }: UseQueryResult) => !isPending || fetchStatus === 'paused';

/** What the person's own sales say, over the months that Home reads too: this one and the two before. Undefined while it is being read. */
export function useOwnFigures(): Own | undefined {
  const today = dayOf(new Date());
  const months = aroundMonth(today.slice(0, 7));
  const entries = useEntries(months);
  const orders = useOrders(months);
  if (!isSettled(entries) || !isSettled(orders)) return undefined;
  const { finished, deliveryRate, adsPerOrder } = kpis({ entries: entries.data ?? [], orders: orders.data ?? [], time: [], period: { from: months.from, to: today } });
  if (finished < ENOUGH_ORDERS || deliveryRate === 'too_few') return { arrives: null, ads: null };
  // With no ads recorded, setting some aside is safer than taking them for free.
  return { arrives: Math.max(1, Math.round(deliveryRate * 100)), ads: adsPerOrder === null || adsPerOrder === 0 ? null : Math.round(adsPerOrder) };
}
