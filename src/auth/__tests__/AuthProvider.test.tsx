import 'fake-indexeddb/auto';

import { AuthRetryableFetchError } from '@supabase/supabase-js';
import { persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { act, renderHook, waitFor } from '@testing-library/react';
import { keys } from 'idb-keyval';
import { beforeEach, expect, test, vi } from 'vitest';

import { clearCache, createUserCache } from '../../lib/offlineCache.ts';
import { AUTH_STORAGE_KEY } from '../../lib/storedSession.ts';
import { AuthProvider, useSession } from '../AuthProvider.tsx';

type Listener = (event: string, session: { user: { id: string; email?: string } } | null) => void;
const server = vi.hoisted(() => ({ emit: undefined as unknown as Listener, signOut: vi.fn() }));
vi.mock('../../lib/supabase.ts', () => ({
  supabase: {
    from: () => ({ delete: () => ({ neq: () => Promise.resolve({ error: null }) }) }),
    auth: {
      onAuthStateChange: (listener: Listener) => {
        server.emit = listener;
        return { data: { subscription: { unsubscribe: () => undefined } } };
      },
      signOut: server.signOut,
    },
  },
}));

beforeEach(async () => {
  await clearCache();
  localStorage.clear();
  history.replaceState(null, '', '/');
  server.signOut.mockReset().mockResolvedValue({ error: null });
});

const storeSession = () => { localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({ refresh_token: 'r', user: { id: 'user-a', email: 'ana@example.com' } })); };
const saveData = async () => {
  const cache = createUserCache('user-a');
  cache.client.setQueryData(['profile'], { display_name: 'Ana' });
  await persistQueryClientSave({ queryClient: cache.client, ...cache.persistOptions });
};
const start = () => renderHook(() => useSession(), { wrapper: AuthProvider }).result;

test('with nothing saved the person is signed out, and a sign-in lets them in', () => {
  const session = start();
  expect(session.current.status).toBe('signed_out');
  act(() => { server.emit('SIGNED_IN', { user: { id: 'user-a', email: 'ana@example.com' } }); });
  expect(session.current).toMatchObject({ status: 'signed_in', userId: 'user-a', email: 'ana@example.com' });
});

test('a saved session opens at once and stays while the server cannot confirm it', () => {
  storeSession();
  const session = start();
  expect(session.current.status).toBe('signed_in');
  act(() => { server.emit('INITIAL_SESSION', null); });
  expect(session.current.status).toBe('signed_in');
});

test('when the server ends the session, the data leaves the device', async () => {
  storeSession();
  await saveData();
  const session = start();
  act(() => { server.emit('SIGNED_OUT', null); });
  expect(session.current.status).toBe('signed_out');
  await waitFor(async () => { expect(await keys()).toEqual([]); });
});

test('signing out works with no connection: the session and the data leave this device', async () => {
  storeSession();
  await saveData();
  server.signOut.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) });
  const session = start();
  await act(async () => { expect(await session.current.signOut()).toBeNull(); });
  expect(server.signOut).toHaveBeenCalledWith({ scope: 'local' });
  expect(session.current.status).toBe('signed_out');
  expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull();
  expect(await keys()).toEqual([]);
});

test('signing out everywhere needs the server: if it fails, it says so and nothing changes', async () => {
  storeSession();
  server.signOut.mockResolvedValue({ error: new AuthRetryableFetchError('Failed to fetch', 0) });
  const session = start();
  await act(async () => { expect(await session.current.signOut(true)).toBe('auth.error.network'); });
  expect(server.signOut).toHaveBeenCalledWith({ scope: 'global' });
  expect(session.current.status).toBe('signed_in');
});

test.each(['?error=access_denied&error_description=not_invited', '#error=access_denied&error_description=not_invited'])(
  'coming back from Google without an invitation shows why and cleans the address (%s)',
  (address) => {
    history.replaceState(null, '', `/${address}`);
    const session = start();
    expect(session.current).toMatchObject({ status: 'signed_out', returnError: 'auth.error.not_invited' });
    expect(location.search + location.hash).toBe('');
  },
);

test('coming back from Google waits for the sign-in instead of showing the form', () => {
  history.replaceState(null, '', '/?code=abc');
  const session = start();
  expect(session.current.status).toBe('loading');
  act(() => { server.emit('INITIAL_SESSION', null); });
  expect(session.current).toMatchObject({ status: 'signed_out', returnError: 'auth.error.generic' });
});
