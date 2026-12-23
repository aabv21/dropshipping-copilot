import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

export type Product = { id: string; name: string };

const KEY = ['products'];

async function readProducts(): Promise<Product[]> {
  const { data } = await supabase.from('products').select('id, name').order('name').throwOnError();
  return data;
}

export const useProducts = () => useQuery({ queryKey: KEY, queryFn: readProducts });

/** The product with that name, added if it is new. The database keeps one per name, so trying again never leaves two. */
export function useProductNamed(): (name: string) => Promise<{ id: string } | { error: 'save.offline' | 'save.failed' | 'save.unsure' }> {
  const client = useQueryClient();
  return useCallback(async (name) => {
    if (isOffline()) return { error: 'save.offline' };
    const { error, status } = await supabase.from('products').insert({ id: crypto.randomUUID(), name });
    if (status === 0) return { error: 'save.unsure' };
    // 23505: it was already there, perhaps from another device.
    if (error !== null && error.code !== '23505') return { error: 'save.failed' };
    const products = await client.query({ queryKey: KEY, queryFn: readProducts, staleTime: 0 }).catch(() => []);
    const saved = products.find((product) => product.name.toLowerCase() === name.toLowerCase());
    return saved ?? { error: 'save.failed' };
  }, [client]);
}
