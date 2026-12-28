import { createAsyncStoragePersister } from '@tanstack/query-async-storage-persister';
import { onlineManager, QueryClient } from '@tanstack/react-query';
import type { PersistQueryClientOptions } from '@tanstack/react-query-persist-client';
import { clear, del, get, set } from 'idb-keyval';

import { version } from '../../package.json';

/** Where the first steps were left, so closing the app halfway loses nothing. */
export const FIRST_STEP_KEY = 'first-step';
/** The timer of the work being done. */
export const TIMER_KEY = 'timer';
/** This person doesn't want to be asked again about the notices on this device. */
export const NO_PUSH_KEY = 'no-push';
/** This person was told who turns their voice into text. */
export const VOICE_KEY = 'voice-told';
/** This person wants the answers read aloud on this device. */
export const READ_KEY = 'read-aloud';

/** Which shop this person said that has its notices made, by its address: only Shopify knows it for sure. */
export const SHOP_STEP_KEY = 'shop-step';

/** Asked before every request a person is waiting for: with no connection and an hour gone, supabase-js spends 25 seconds trying to renew the session before it fails. */
export const isOffline = () => !navigator.onLine;

const MONTH_MS = 30 * 24 * 60 * 60 * 1000;

export type UserCache = { client: QueryClient; persistOptions: Omit<PersistQueryClientOptions, 'queryClient'> };

let open: { client: QueryClient; closed: boolean }[] = [];

/** The last data read, kept on the device. One client and one key per person, so nobody sees another's. */
export function createUserCache(userId: string): UserCache {
  // The library assumes a connection until it hears otherwise, and an app opened offline hears nothing.
  if (isOffline()) onlineManager.setOnline(false);
  // Kept in memory for as long as the app is open: what is dropped from memory is dropped from the device too.
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity, staleTime: 30_000 } } });
  // Photos are heavy and may show a home, so they don't stay. Said here because one that was saved or brought back would keep the rule above.
  client.setQueryDefaults(['photo'], { gcTime: 5 * 60_000 });
  // What bringing a file would do is only true for that file and that moment.
  client.setQueryDefaults(['orders', 'look'], { gcTime: 0 });
  const state = { client, closed: false };
  open.push(state);
  const persister = createAsyncStoragePersister({
    key: `cache:${userId}`,
    storage: {
      getItem: async (key) => (await get<string>(key)) ?? null,
      // Saves are delayed: one still waiting when the person signs out must not write their data back.
      setItem: async (key, value: string) => {
        if (!state.closed) await set(key, value);
      },
      removeItem: del,
    },
  });
  return { client, persistOptions: { persister, maxAge: MONTH_MS, buster: version } };
}

/** On sign-out: nothing of anyone stays on the device or in memory. */
export async function clearCache(): Promise<void> {
  for (const state of open) {
    state.closed = true;
    state.client.clear();
  }
  open = [];
  for (const key of [FIRST_STEP_KEY, TIMER_KEY, NO_PUSH_KEY, VOICE_KEY, READ_KEY, SHOP_STEP_KEY]) localStorage.removeItem(key);
  await clear();
}
