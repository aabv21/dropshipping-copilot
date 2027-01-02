import { useSearchParams } from 'react-router';

import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { dayOf, moveDay } from '../i18n/dates.ts';

const MONTH = /^20\d\d-(?:0[1-9]|1[0-2])$/;
const thisMonth = () => dayOf(new Date()).slice(0, 7);

/** The month, the view and the open panel are part of the address, so the back button of a phone closes a panel and a link can open it. */
export function address(path: '/ledger' | '/ledger/orders', { month = thisMonth(), ...rest }: { month?: string; week?: string; product?: string; campaign?: string; show?: 'done'; open?: string; is?: string; same?: string } = {}): string {
  const params = new URLSearchParams({ ...(month !== thisMonth() && { month }), ...rest });
  return params.size === 0 ? path : `${path}?${params.toString()}`;
}

/** The month in the address, or the current one if there is none that makes sense. */
export function useMonth(): string {
  const [params] = useSearchParams();
  const asked = params.get('month') ?? '';
  return MONTH.test(asked) && asked < thisMonth() ? asked : thisMonth();
}

/** Two real days, in order. */
export const isPeriod = ({ from, to }: Period) => from >= '2000-01-01' && from <= to && to <= '2100-01-01';

/** The link that opens a panel of Numbers, over whatever period is being seen. */
export function usePanel(open: 'time' | 'report'): string {
  const [params] = useSearchParams();
  const next = new URLSearchParams(params);
  next.set('open', open);
  return `/ledger/numbers?${next.toString()}`;
}

/** The week in the address, by its first day: what a bar of the chart opens. */
export function useWeek(): Period | undefined {
  const [params] = useSearchParams();
  const from = params.get('week') ?? '';
  return /^20\d\d-\d\d-\d\d$/.test(from) && !Number.isNaN(Date.parse(from)) ? { from, to: moveDay(from, 6) } : undefined;
}
