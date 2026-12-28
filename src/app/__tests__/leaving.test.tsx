import 'fake-indexeddb/auto';

import { persistQueryClientSave } from '@tanstack/react-query-persist-client';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { keys } from 'idb-keyval';
import { createMemoryRouter } from 'react-router';
import { expect, test, vi } from 'vitest';

import { clearCache, createUserCache } from '../../lib/offlineCache.ts';
import { AUTH_STORAGE_KEY } from '../../lib/storedSession.ts';
import { profile } from '../../test/profile.ts';
import { fakeServer } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';
import { App } from '../App.tsx';
import { routes } from '../routes.tsx';

// With the real supabase-js: with no connection and an hour gone, it keeps trying to renew the session for 25 seconds.
test('signing out does not wait for a server that does not answer', async () => {
  await clearCache();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a');
  const saved = createUserCache('user-a');
  saved.client.setQueryData(['profile'], profile);
  await persistQueryClientSave({ queryClient: saved.client, ...saved.persistOptions });
  fakeServer(profile).online = false;

  render(<App router={createMemoryRouter(routes, { initialEntries: ['/more'] })} />);
  await userEvent.click(await screen.findByRole('button', { name: 'Cerrar sesión' }));
  expect(await screen.findByRole('heading', { name: 'Entra con tu correo' })).toBeVisible();
  await waitFor(async () => { expect(await keys()).toEqual([]); });
  await waitFor(() => { expect(localStorage.getItem(AUTH_STORAGE_KEY)).toBeNull(); }, { timeout: 3_000 });
  vi.unstubAllGlobals();
});
