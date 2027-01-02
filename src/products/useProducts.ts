import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

export type Product = { id: string; name: string };
/** `id` is empty for the whole business. `name` is a string while a new product is being written. */
export type PickedProduct = { id: string; name: string | null };

/** The most that the database keeps of one person. */
export const PRODUCT_LIMIT = 500;

const KEY = ['products'];

async function readProducts(): Promise<Product[]> {
  const { data } = await supabase.from('products').select('id, name').order('name').throwOnError();
  return data;
}

export const useProducts = () => useQuery({ queryKey: KEY, queryFn: readProducts });

/** The id of what was picked, adding the product if it is new. The database keeps one per name, so trying again never leaves two. */
export function useProductId(): (picked: PickedProduct) => Promise<{ id: string } | { error: 'save.offline' | 'save.failed' | 'save.unsure' | 'product.full' }> {
  const client = useQueryClient();
  return useCallback(async ({ id, name: typed }) => {
    if (typed === null) return { id };
    const name = typed.trim();
    if (isOffline()) return { error: 'save.offline' };
    const added = { id: crypto.randomUUID(), name };
    const { error, status } = await supabase.from('products').insert(added);
    if (error === null) {
      client.setQueryData<Product[]>(KEY, (now) => now && [...now, added]);
      void client.invalidateQueries({ queryKey: KEY });
      return added;
    }
    if (status === 0) return { error: 'save.unsure' };
    if (error.message === 'too_many_products') return { error: 'product.full' };
    // 23505: it was already there, perhaps from another device.
    if (error.code !== '23505') return { error: 'save.failed' };
    const products = await client.query({ queryKey: KEY, queryFn: readProducts, staleTime: 0 }).catch(() => []);
    const saved = products.find((product) => product.name.toLowerCase() === name.toLowerCase());
    return saved ?? { error: 'save.failed' };
  }, [client]);
}
