import 'fake-indexeddb/auto';

import { render, screen, within } from '@testing-library/react';
import { createMemoryRouter } from 'react-router';
import { vi } from 'vitest';

import { App } from '../app/App.tsx';
import { routes } from '../app/routes.tsx';
import { clearCache } from '../lib/offlineCache.ts';
import { signInOnDevice } from './session.ts';

/** Someone signed in, in Spanish, on Wednesday 23 December 2026. */
export async function arrive() {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) });
  await clearCache();
  localStorage.clear();
  localStorage.setItem('locale', 'es');
  signInOnDevice('user-a', Date.now() / 1_000 + 3_600);
}

export function open(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<App router={router} />);
  return router;
}

/** Numbers are written with spaces that can't break the line. */
export const plain = (text: string | null | undefined) => text?.replace(/\s+/g, ' ');

/** The card under a heading. */
export async function card(name: string | RegExp) {
  const section = (await screen.findByRole('heading', { name })).closest('section') as HTMLElement;
  return { ...within(section), text: () => plain(section.textContent) };
}
