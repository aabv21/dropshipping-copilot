import 'fake-indexeddb/auto';

import { persistQueryClientRestore, persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { keys } from 'idb-keyval';
import { beforeEach, expect, test } from 'vitest';

import { clearCache, createUserCache } from '../offlineCache.ts';

const save = (cache: ReturnType<typeof createUserCache>) => persistQueryClientSave({ queryClient: cache.client, ...cache.persistOptions });
const restore = async (userId: string) => {
  const cache = createUserCache(userId);
  await persistQueryClientRestore({ queryClient: cache.client, ...cache.persistOptions });
  return cache.client.getQueryData(['profile']);
};

beforeEach(clearCache);

test('what one person saved comes back for them and never for someone else', async () => {
  const ana = createUserCache('user-a');
  ana.client.setQueryData(['profile'], { display_name: 'Ana' });
  await save(ana);
  expect(await restore('user-b')).toBeUndefined();
  expect(await restore('user-a')).toEqual({ display_name: 'Ana' });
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
