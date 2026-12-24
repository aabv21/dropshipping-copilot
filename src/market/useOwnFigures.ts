import type { UseQueryResult } from '@tanstack/react-query';

import { aroundMonth } from '../../supabase/functions/_shared/days.ts';
import { type Own, ownFigures } from '../../supabase/functions/_shared/known.ts';
import { dayOf } from '../i18n/dates.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { useOrders } from '../orders/useOrders.ts';

export type { Own } from '../../supabase/functions/_shared/known.ts';

/** Nothing else will come: it was read, it failed, or there is no connection. */
export const isSettled = ({ isPending, fetchStatus }: UseQueryResult) => !isPending || fetchStatus === 'paused';

/** What the person's own sales say, over the months that Home reads too: this one and the two before. Undefined while it is being read. */
export function useOwnFigures(): Own | undefined {
  const today = dayOf(new Date());
  const months = aroundMonth(today.slice(0, 7));
  const entries = useEntries(months);
  const orders = useOrders(months);
  if (!isSettled(entries) || !isSettled(orders)) return undefined;
  return ownFigures(entries.data ?? [], orders.data ?? [], { from: months.from, to: today });
}
