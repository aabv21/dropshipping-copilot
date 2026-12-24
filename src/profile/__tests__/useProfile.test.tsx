import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook } from '@testing-library/react';
import { expect, test, vi } from 'vitest';

import { AuthProvider } from '../../auth/AuthProvider.tsx';
import { profile } from '../../test/profile.ts';
import { fakeServer } from '../../test/server.ts';
import { signInOnDevice } from '../../test/session.ts';
import { useSaveProfile } from '../useProfile.ts';

// With the real supabase-js, which first spends 25 seconds trying to renew a session whose hour is over.
test('with no connection it says at once that it was not saved', async () => {
  signInOnDevice('user-a');
  fakeServer(profile).online = false;
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  const { result } = renderHook(() => useSaveProfile(), {
    wrapper: ({ children }) => <QueryClientProvider client={new QueryClient()}><AuthProvider>{children}</AuthProvider></QueryClientProvider>,
  });
  expect(await result.current({ display_name: 'Ana' })).toBe('save.offline');
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
}, 2_000);
