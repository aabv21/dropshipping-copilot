import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { ORDERS } from '../orders/useOrders.ts';
import { type PickedProduct, useProductId } from '../products/useProducts.ts';
import type { ImportExpense, ImportOrder } from './rows.ts';
import { simple } from './table.ts';

export type WithId<T> = T & { id: string };
export type Rows = { kind: 'orders'; rows: readonly WithId<ImportOrder>[] } | { kind: 'expenses'; rows: readonly WithId<ImportExpense>[] };
/** The product of the app that each text of the file is. */
export type Picks = ReadonlyMap<string, PickedProduct>;
export interface Brought { saved: number; moved: number; failure: MessageKey | null }

/** The most that the database takes at a time. */
const ORDERS_AT_A_TIME = 200;
/** Each expense is a request. More at once would only wait in the browser. */
const EXPENSES_AT_A_TIME = 8;

const parts = <T>(rows: readonly T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));

/** Saves the rows in parts, and stops at the first that fails. Doing it again finishes it: what was already saved is recognized. */
export function useBring() {
  const client = useQueryClient();
  const productId = useProductId();
  return useCallback(async (batch: Rows, picks: Picks, onProgress: (done: number) => void): Promise<Brought> => {
    let [saved, moved, tried] = [0, 0, 0];
    const products = new Map<string, string>();
    const bring = async (): Promise<MessageKey | null> => {
      if (isOffline()) return 'save.offline';
      for (const name of new Set(batch.rows.map(({ product }) => simple(product)))) {
        const picked = picks.get(name);
        if (picked === undefined) continue;
        const found = await productId(picked);
        if ('error' in found) return found.error;
        products.set(name, found.id);
      }
      if (batch.kind === 'orders') {
        for (const part of parts(batch.rows, ORDERS_AT_A_TIME)) {
          const result = await supabase.rpc('import_orders', {
            p_orders: part.map(({ id, product, units, amount, day, state, stateDay, shipping }) => ({ id, product: products.get(simple(product)), units, amount, day, state, state_day: stateDay, shipping })),
          });
          const failure = failureOf(result);
          if (failure !== null) return failure;
          saved += result.data?.filter(({ done }) => done === 'saved').length ?? 0;
          moved += result.data?.filter(({ done }) => done === 'moved').length ?? 0;
          onProgress(tried += part.length);
        }
        return null;
      }
      for (const part of parts(batch.rows, EXPENSES_AT_A_TIME)) {
        const failures = await Promise.all(part.map(async ({ id, type, amount, day, product, note }) => {
          const about = products.get(simple(product));
          return failureOf(await supabase.rpc('add_entry', { p_id: id, p_type: type, p_day: day, p_amount: amount, p_currency: 'COP', ...(about === undefined ? {} : { p_product: about }), ...(note === '' ? {} : { p_note: note }) }));
        }));
        saved += failures.filter((failure) => failure === null).length;
        // One that was there with another type is one the person already had.
        const failure = failures.find((one) => one !== null && one !== 'ledger.already_saved');
        if (failure !== undefined) return failure;
        onProgress(tried += part.length);
      }
      return null;
    };
    const failure = await bring();
    // Only at the end: after each part, every list on screen would be read again. After a failure too, because some were saved.
    await Promise.race([Promise.all([ORDERS, ENTRIES].map((queryKey) => client.invalidateQueries({ queryKey }))), new Promise((resolve) => { setTimeout(resolve, 3_000); })]);
    return { saved, moved, failure };
  }, [client, productId]);
}
