import { vi } from 'vitest';

import type { Profile } from '../profile/useProfile.ts';

interface Call { method: string; path: string; body: unknown }

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

/** The database as the real client sees it, for one person. `online` cuts the connection, `delay` makes it slow (in ms) and `ratesFail` breaks the dollar rate. */
export function fakeServer(profile: Profile, rates: { day: string; rate: number }[] = []) {
  const server = { profile: { ...profile }, online: true, delay: 0, ratesFail: false, signedInLongAgo: false, code: '123456', calls: [] as Call[] };
  const answer = (input: string | URL | Request, init?: RequestInit) => {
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
    if (path === '/rest/v1/rpc/export_my_data') return Promise.resolve(json({ email: 'user-a@example.com', data: { profiles: [server.profile] } }));
    if (path === '/rest/v1/rpc/delete_my_account') {
      return Promise.resolve(server.signedInLongAgo ? json({ code: 'P0001', message: 'reauth_required' }, 400) : new Response(null, { status: 204 }));
    }
    if (path === '/auth/v1/otp') return Promise.resolve(json({}));
    if (path === '/auth/v1/verify') {
      if ((body as { token: string }).token !== server.code) return Promise.resolve(json({ error_code: 'otp_expired', msg: 'Token has expired or is invalid' }, 403));
      server.signedInLongAgo = false;
      return Promise.resolve(json({ access_token: 'header.payload.signature', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, user: { id: 'user-a', email: 'user-a@example.com' } }));
    }
    if (path === '/rest/v1/exchange_rates') return Promise.resolve(server.ratesFail ? json({ message: 'broken' }, 500) : json(rates));
    if (path === '/auth/v1/logout') return Promise.resolve(new Response(null, { status: 204 }));
    if (path === '/auth/v1/settings') return Promise.resolve(json({ external: {} }));
    return Promise.resolve(json({ message: `not in the fake server: ${path}` }, 404));
  };
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (server.delay > 0) await new Promise((resolve) => setTimeout(resolve, server.delay));
    return answer(input, init);
  });
  return server;
}
