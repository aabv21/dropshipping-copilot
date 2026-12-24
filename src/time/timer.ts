import { useMemo, useSyncExternalStore } from 'react';

import { TIMER_KEY } from '../lib/offlineCache.ts';
import type { PickedProduct } from '../products/useProducts.ts';

/**
 * It lives on the device, so it goes on with the app closed and starts with no connection. `id` is the one its time will be saved with, so
 * saving again can't record it twice. `to` appears when it is stopped: while it can't be saved, it keeps its time.
 */
export type Timer = { id: string; from: number; to?: number; product: PickedProduct };

export const minutesOf = ({ from, to = Date.now() }: Timer) => Math.max(0, Math.floor((to - from) / 60_000));

export function setTimer(timer: Timer | null): void {
  if (timer === null) localStorage.removeItem(TIMER_KEY);
  else localStorage.setItem(TIMER_KEY, JSON.stringify(timer));
  // The browser only tells the other tabs.
  dispatchEvent(new Event('storage'));
}

const subscribe = (changed: () => void) => {
  addEventListener('storage', changed);
  return () => { removeEventListener('storage', changed); };
};

export function useTimer(): Timer | null {
  const saved = useSyncExternalStore(subscribe, () => localStorage.getItem(TIMER_KEY));
  return useMemo(() => (saved === null ? null : JSON.parse(saved) as Timer), [saved]);
}
