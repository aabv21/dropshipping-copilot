import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { failed } from './useChecks.ts';

export type PhotoRow = Pick<Database['public']['Tables']['product_photos']['Row'], 'product_id' | 'image'>;

const keyOf = (id: string) => ['photo', id];

/** The photo of a product, or null. Read alone, only where it is shown: a list of them would be megabytes. */
export const usePhoto = (id: string) => useQuery({
  queryKey: keyOf(id),
  // Everything in memory is written to the device each time anything changes, so these don't stay.
  gcTime: 5 * 60_000,
  queryFn: async ({ signal }) => (await supabase.from('product_photos').select('image').eq('product_id', id).abortSignal(signal).maybeSingle().throwOnError()).data?.image ?? null,
});

/** Both are harmless to repeat. */
export function useWritePhoto() {
  const client = useQueryClient();
  return useMemo(() => {
    const keep = async (id: string, image: string | null, status: number, isSaved: boolean): Promise<MessageKey | null> => {
      if (!isSaved) return failed(status);
      await client.cancelQueries({ queryKey: keyOf(id) });
      client.setQueryData(keyOf(id), image);
      return null;
    };
    return {
      savePhoto: async (id: string, image: string): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('product_photos').upsert({ product_id: id, image }, { onConflict: 'user_id,product_id' });
        return keep(id, image, status, error === null);
      },
      removePhoto: async (id: string): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('product_photos').delete().eq('product_id', id);
        return keep(id, null, status, error === null);
      },
    };
  }, [client]);
}
