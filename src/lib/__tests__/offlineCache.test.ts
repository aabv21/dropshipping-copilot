import 'fake-indexeddb/auto';

import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { keys } from 'idb-keyval';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { clearCache, createUserCache } from '../offlineCache.ts';

const save = (cache: ReturnType<typeof createUserCache>) => persistQueryClientSave({ queryClient: cache.client, ...cache.persistOptions });
const restore = async (userId: string) => {
  const cache = createUserCache(userId);
  await persistQueryClientRestore({ queryClient: cache.client, ...cache.persistOptions });
  return cache.client.getQueryData(['profile']);
};

beforeEach(clearCache);
afterEach(() => { vi.useRealTimers(); });

test('what one person saved comes back for them and never for someone else', async () => {
  const ana = createUserCache('user-a');
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await save(ana);
  expect(await restore('user-b')).toBeUndefined();
  expect(await restore('user-a')).toEqual({ display_name: 'Ana' });
});

test('photos leave memory after a while, and with it the device. The rest stays', async () => {
  const ana = createUserCache('user-a');
  ana.client.setQueryData(['photo', 'p'], 'data:image/jpeg;base64,AAAA');
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await save(ana);
  // As when the app is opened again: neither was read, only brought back.
  const again = createUserCache('user-a');
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  await persistQueryClientRestore({ queryClient: again.client, ...again.persistOptions });
  expect(again.client.getQueryData(['photo', 'p'])).toBeDefined();
  again.client.setQueryData(['photo', 'new'], 'data:image/jpeg;base64,BBBB');
  vi.advanceTimersByTime(5 * 60_000 + 1);
  expect(again.client.getQueryCache().findAll({ queryKey: ['photo'] })).toEqual([]);
  expect(again.client.getQueryData(['profile'])).toEqual({ display_name: 'Ana' });
});

test('clearing leaves nothing on the device or in memory', async () => {
  const ana = createUserCache('user-a');
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await save(ana);
  expect(await keys()).toHaveLength(1);
  await clearCache();
  expect(await keys()).toEqual([]);
  expect(ana.client.getQueryData(['profile'])).toBeUndefined();
});

test('a save still waiting when the person signs out is dropped', async () => {
  const ana = createUserCache('user-a');
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await clearCache();
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await save(ana);
  expect(await keys()).toEqual([]);
});
