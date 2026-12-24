import type { UseQueryResult } from '@tanstack/react-query';

import { ENOUGH_ORDERS, kpis } from '../../supabase/functions/_shared/kpis.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { aroundMonth } from '../numbers/period.ts';
import { useOrders } from '../orders/useOrders.ts';

/** Of every 100 orders, how many arrive, and what ads cost for each one placed. Null while there isn't enough to know. */
export interface Own { arrives: number | null; ads: number | null }

/** Of each sale, less than this in ads isn't believable for someone who sells with them. */
const LEAST_ADS = 0.05;

/** Nothing else will come: it was read, it failed, or there is no connection. */
export const isSettled = ({ isPending, fetchStatus }: UseQueryResult) => !isPending || fetchStatus === 'paused';

/** What the person's own sales say, over the months that Home reads too: this one and the two before. Undefined while it is being read. */
export function useOwnFigures(): Own | undefined {
  const today = dayOf(new Date());
  const months = aroundMonth(today.slice(0, 7));
  const entries = useEntries(months);
  const orders = useOrders(months);
  if (!isSettled(entries) || !isSettled(orders)) return undefined;
  const { finished, deliveryRate, adsPerOrder, averageOrder } = kpis({ entries: entries.data ?? [], orders: orders.data ?? [], time: [], period: { from: months.from, to: today } });
  if (finished < ENOUGH_ORDERS || deliveryRate === 'too_few') return { arrives: null, ads: null };
  // With hardly any ads recorded, some are probably missing: setting money aside is safer than taking them for cheap.
  const isKnown = adsPerOrder !== null && averageOrder !== null && adsPerOrder >= averageOrder * LEAST_ADS;
  return { arrives: Math.max(1, Math.round(deliveryRate * 100)), ads: isKnown ? Math.round(adsPerOrder) : null };
}
