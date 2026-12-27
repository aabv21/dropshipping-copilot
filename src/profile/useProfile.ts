import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

import { useSession } from '../auth/AuthProvider.tsx';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

export type Profile = Omit<Database['public']['Tables']['profiles']['Row'], 'user_id' | 'created_at' | 'updated_at'>;
/** What a person may change; the rest is refused by the database. */
export type ProfileUpdate = Partial<Omit<Profile, 'country' | 'main_currency' | 'onboarding_completed_at'>>;
export type SaveError = 'save.offline' | 'save.failed';

const KEY = ['profile'];
const COLUMNS = 'display_name, language, theme, palette, timezone, country, main_currency, sells_on, niches_liked, niches_never, experience, monthly_test_budget, max_loss_per_test, notify_limit, notify_late, notify_done, notify_week, notify_shop, notify_meta, notify_details, quiet_from, quiet_to, premium_interest_at, onboarding_completed_at';

export function useProfile() {
  return useQuery({
    queryKey: KEY,
    queryFn: async ({ signal }): Promise<Profile> => {
      const { data } = await supabase.from('profiles').select(COLUMNS).abortSignal(signal).single().throwOnError();
      return data;
    },
  });
}

/** Status 0 is a request that never got an answer. */
const saveError = (status: number): SaveError => (status === 0 ? 'save.offline' : 'save.failed');

async function keep(client: QueryClient, change: (now: Profile | undefined) => Profile | undefined) {
  // A read already under way would bring back the old values.
  await client.cancelQueries({ queryKey: KEY });
  client.setQueryData(KEY, change);
}

/** Saves the given fields and leaves the rest alone. Null when they were saved. */
export function useSaveProfile(): (fields: ProfileUpdate) => Promise<SaveError | null> {
  const client = useQueryClient();
  const { userId } = useSession();
  return useCallback(async (fields) => {
    if (Object.keys(fields).length === 0) return null;
    if (isOffline()) return 'save.offline';
    const { data, error, status } = await supabase.from('profiles').update(fields).eq('user_id', userId ?? '').select(COLUMNS).single();
    if (error !== null) return saveError(status);
    await keep(client, () => data);
    return null;
  }, [client, userId]);
}

/** Marks the first steps as finished. The database refuses it without a budget. */
export function useCompleteOnboarding(): () => Promise<SaveError | null> {
  const client = useQueryClient();
  return useCallback(async () => {
    if (isOffline()) return 'save.offline';
    const { error, status } = await supabase.rpc('complete_onboarding');
    if (error !== null) return saveError(status);
    await keep(client, (now) => (now === undefined ? now : { ...now, onboarding_completed_at: new Date().toISOString() }));
    return null;
  }, [client]);
}
