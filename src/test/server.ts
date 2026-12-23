import { vi } from 'vitest';

import type { Profile } from '../profile/useProfile.ts';

interface Call { method: string; path: string; body: unknown }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The database as the real client sees it, for one person. Set `online` to false to cut the connection. */
export function fakeServer(profile: Profile, rates: { day: string; rate: number }[] = []) {
  const server = { profile: { ...profile }, online: true, calls: [] as Call[] };
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    if (!server.online) return Promise.reject(new TypeError('Failed to fetch'));
    const path = new URL(input instanceof Request ? input.url : input).pathname;
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    server.calls.push({ method, path, body });
    if (path === '/rest/v1/profiles') {
      if (method === 'PATCH') Object.assign(server.profile, body);
      return Promise.resolve(json(server.profile));
    }
    if (path === '/rest/v1/rpc/complete_onboarding') {
      server.profile.onboarding_completed_at = new Date().toISOString();
      return Promise.resolve(new Response(null, { status: 204 }));
    }
    if (path === '/rest/v1/exchange_rates') return Promise.resolve(json(rates));
    if (path === '/auth/v1/logout') return Promise.resolve(new Response(null, { status: 204 }));
    if (path === '/auth/v1/settings') return Promise.resolve(json({ external: {} }));
    return Promise.resolve(json({ message: `not in the fake server: ${path}` }, 404));
  });
  return server;
}
