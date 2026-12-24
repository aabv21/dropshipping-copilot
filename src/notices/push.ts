import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { MessageKey } from '../i18n/index.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { failed } from '../market/useChecks.ts';

/** `install`: an iPhone gives notices only to an installed app. Null: not in this browser, or the owner hasn't made the keys. */
export type PushState = 'install' | 'blocked' | 'off' | 'on' | null;

/** Read each time it is needed, so that a build without it offers nothing. */
const publicKey = () => (import.meta.env['VITE_PUSH_PUBLIC_KEY'] as string | undefined) ?? '';
const devices = () => supabase.from('push_devices');

async function readPush(): Promise<PushState> {
  if (publicKey() === '') return null;
  // Only Safari on an iPhone or an iPad has `standalone`: false in the browser, true in the installed app.
  if (!('PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator)) return Reflect.get(navigator, 'standalone') === false ? 'install' : null;
  const { pushManager } = await navigator.serviceWorker.ready;
  const subscription = await pushManager.getSubscription();
  if (subscription !== null) {
    const { data } = await devices().select('endpoint').eq('endpoint', subscription.endpoint).throwOnError();
    if (data.length > 0 && Notification.permission === 'granted') return 'on';
    // Of whoever used this device before, or turned off from another one.
    await subscription.unsubscribe();
  }
  return Notification.permission === 'denied' ? 'blocked' : 'off';
}

async function start(): Promise<MessageKey | null> {
  if (isOffline()) return 'save.offline';
  // The browser asks the person. Whatever they answer isn't a mistake: the screen changes with it.
  if (await Notification.requestPermission() !== 'granted') return null;
  try {
    const { pushManager } = await navigator.serviceWorker.ready;
    // One made with other keys can't be used, and stops this one from being made.
    await (await pushManager.getSubscription())?.unsubscribe();
    const subscription = await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey() });
    const { keys = {} } = subscription.toJSON();
    const { error, status } = await supabase.rpc('save_push', { p_endpoint: subscription.endpoint, p_p256dh: keys['p256dh'] ?? '', p_auth: keys['auth'] ?? '' });
    if (error === null) return null;
    await subscription.unsubscribe();
    // The address is of a browser whose maker isn't one of those accepted.
    return error.code === '23514' ? 'push.failed' : failed(status);
  } catch {
    return 'push.failed';
  }
}

/** How long the server has to forget this device. Without it, it finds out the next time it writes to it. */
const FORGET_MS = 1_000;

/** Takes the notices off this device, also those on its screen. It works without a server: what the browser forgets can't be written to. */
export async function stopPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  // Not `ready`, which waits for ever where nothing was installed.
  const registration = await navigator.serviceWorker.getRegistration();
  for (const shown of await registration?.getNotifications() ?? []) shown.close();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription == null) return;
  await Promise.allSettled([subscription.unsubscribe(), devices().delete().eq('endpoint', subscription.endpoint).abortSignal(AbortSignal.timeout(FORGET_MS))]);
}

/** Takes them off every device of the person. True when it was done. */
export const stopEverywhere = async (): Promise<boolean> => (await devices().delete().neq('endpoint', '')).error === null;

const KEY = ['push'];

/** Whether this device gets the notices. Undefined until it is known. */
export const usePush = () => useQuery({ queryKey: KEY, queryFn: readPush }).data;

export function useChangePush() {
  const client = useQueryClient();
  return useMemo(() => {
    const then = async (failure: MessageKey | null) => {
      await client.invalidateQueries({ queryKey: KEY });
      return failure;
    };
    return { start: async () => then(await start()), stop: async () => { await stopPush(); return then(null); } };
  }, [client]);
}
