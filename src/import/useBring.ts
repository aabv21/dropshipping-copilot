import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';

import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAgain } from '../lib/readAgain.ts';
import { supabase } from '../lib/supabase.ts';
import { ORDERS } from '../orders/useOrders.ts';
import { type PickedProduct, type Product, useProductId } from '../products/useProducts.ts';
import { type Done, doneOf, type ImportExpense, type ImportOrder } from './rows.ts';
import { simple } from './table.ts';

export type WithId<T> = T & { id: string };
export type Rows = { kind: 'orders'; /** From the shop itself, whose orders have a row for each product. */ isShop: boolean; rows: readonly WithId<ImportOrder>[] } | { kind: 'expenses'; rows: readonly WithId<ImportExpense>[] };
/** The product of the app that each text of the file is. */
export type Picks = ReadonlyMap<string, PickedProduct>;
export interface Brought { saved: number; moved: number; failure: MessageKey | null; /** Where to see it, if it isn't in the accounts. */ see?: string }

/** The most that the database takes at a time. */
const ORDERS_AT_A_TIME = 200;
/** Each expense is a request. More at once would only wait in the browser. */
const EXPENSES_AT_A_TIME = 8;

const parts = <T>(rows: readonly T[], size: number) => Array.from({ length: Math.ceil(rows.length / size) }, (_, index) => rows.slice(index * size, (index + 1) * size));

type OrderRows = Extract<Rows, { kind: 'orders' }>;

/** The rows of each order. In any other file each row is one. */
export const salesOf = ({ rows, isShop }: OrderRows) => [...rows.reduce((found, row) => {
  const sale = isShop ? `${row.number ?? ''} ${row.day}` : row.id;
  return found.set(sale, [...(found.get(sale) ?? []), row]);
}, new Map<string, WithId<ImportOrder>[]>()).values()];

/** In parts of what the database takes at a time. An order is never cut in two, because its total is shared among all its products. */
function packsOf(batch: OrderRows) {
  const packs: WithId<ImportOrder>[][] = [[]];
  for (const sale of salesOf(batch)) {
    const last = packs.at(-1) ?? [];
    if (last.length > 0 && last.length + sale.length > ORDERS_AT_A_TIME) packs.push([...sale]);
    else last.push(...sale);
  }
  return packs;
}

const send = (rows: readonly WithId<ImportOrder>[], isShop: boolean, idOf: (product: string) => string | undefined, look: boolean) => supabase.rpc('import_orders', {
  p_orders: rows.map(({ id, number, supplierNumber, product, units, amount, day, state, stateDay, shipping }) => ({ id, number, supplier_number: supplierNumber, product: idOf(simple(product)), units, amount, day, state, state_day: stateDay, shipping })),
  p_is_shop: isShop, p_look: look,
});

export interface Looked { id: string; done: Done; shipping: number | null }

/** What bringing the orders would do. The database does it and takes it back, so what is shown before can't be something else than what happens after. */
export function useLook(batch: OrderRows, picks: Picks, products: readonly Product[]) {
  // The products that would be created have an id only while the database looks.
  const [{ key, ids }] = useState(() => {
    const made = new Map(products.map(({ id, name }) => [name.toLowerCase(), id]));
    const idOf = ({ id, name }: PickedProduct) => {
      if (name === null) return id;
      const called = name.trim().toLowerCase();
      const found = made.get(called) ?? crypto.randomUUID();
      made.set(called, found);
      return found;
    };
    return { key: crypto.randomUUID(), ids: new Map([...picks].map(([name, picked]) => [name, idOf(picked)])) };
  });
  return useQuery({
    queryKey: [...ORDERS, 'look', key],
    queryFn: async ({ signal }) => (await Promise.all(packsOf(batch).map((pack) => send(pack, batch.isShop, (product) => ids.get(product), true).abortSignal(signal).throwOnError()))).flatMap(({ data }) => data as Looked[]),
  });
}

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
        for (const pack of packsOf(batch)) {
          const result = await send(pack, batch.isShop, (product) => products.get(product), false);
          const failure = failureOf(result);
          if (failure !== null) return failure;
          const answers = new Map(result.data?.map(({ id, done }) => [id, done as Done]));
          const sales = salesOf({ ...batch, rows: pack }).map((rows) => doneOf(rows.flatMap(({ id }) => answers.get(id) ?? [])));
          saved += sales.filter((done) => done === 'saved').length;
          moved += sales.filter((done) => done === 'moved').length;
          onProgress(tried += pack.length);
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
    await readAgain(client, ORDERS, ENTRIES);
    return { saved, moved, failure };
  }, [client, productId]);
}
