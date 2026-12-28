import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { daysBetween } from '../../supabase/functions/_shared/days.ts';
import { dayOf } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { functionUrl, supabase } from '../lib/supabase.ts';
import { failed } from '../market/useChecks.ts';

export type ShopRow = Omit<Database['public']['Tables']['shops']['Row'], 'user_id' | 'not_sales'>;

/** Everything about the shop is kept under it. */
export const SHOP = ['shop'];
const COLUMNS = 'address, domain, since, created_told_at, updated_told_at, last_at, refused_at, has_key';
/** Whoever is in the last step is looking at the screen, waiting for it to change. */
const WATCH_MS = 3_000;
const REFUSALS = new Map<string, MessageKey>([['premium_only', 'shop.only'], ['bad_key', 'shop.key.bad']]);

/** Both notices came at least once, signed with the key that is saved. */
export const isConnected = ({ created_told_at: made, updated_told_at: changed }: ShopRow) => made !== null && changed !== null;
/** Shopify can stop sending without a word, so after this long with nothing it isn't said that all is well. */
const QUIET_DAYS = 7;
/** Why sales may not be coming: the last notice was signed with another key, or how many days ago it came. The notice follows the same rule (private.shop_stopped). */
export function stopOf({ last_at: last, refused_at: refused, since }: ShopRow): 'refused' | number | null {
  if (refused !== null && (last === null || Date.parse(refused) > Date.parse(last))) return 'refused';
  const quiet = daysBetween(dayOf(last ?? since), dayOf(new Date()));
  return quiet >= QUIET_DAYS ? quiet : null;
}
/** Where the shop writes to. */
export const addressOf = ({ address }: ShopRow) => functionUrl(`shopify/${address}`);

/** The shop that tells its sales, or null. While `watches`, it asks again until both notices came. */
export const useShop = (watches = false) => useQuery({
  queryKey: SHOP,
  queryFn: async ({ signal }): Promise<ShopRow | null> => (await supabase.from('shops').select(COLUMNS).abortSignal(signal).maybeSingle().throwOnError()).data,
  refetchInterval: ({ state: { data } }) => (watches && data !== undefined && data !== null && !isConnected(data) ? WATCH_MS : false),
});

/** All of them are harmless to repeat. The key goes to the database and isn't kept anywhere else. */
export function useWriteShop() {
  const client = useQueryClient();
  return useMemo(() => {
    const write = async (ask: () => PromiseLike<{ error: { message: string } | null; status: number }>): Promise<MessageKey | null> => {
      if (isOffline()) return 'save.offline';
      const { error, status } = await ask();
      // Read again even if it failed: it may have been closed on another device.
      await client.invalidateQueries({ queryKey: SHOP });
      return error === null ? null : REFUSALS.get(error.message) ?? failed(status);
    };
    return {
      open: () => write(() => supabase.rpc('open_shop')),
      saveKey: (key: string) => write(() => supabase.rpc('save_shop_key', { p_key: key })),
      close: () => write(() => supabase.rpc('close_shop')),
    };
  }, [client]);
}
