import { createClient } from '@supabase/supabase-js';

import type { Database } from './database.types.ts';
import { AUTH_STORAGE_KEY } from './storedSession.ts';

const url = import.meta.env['VITE_SUPABASE_URL'] as string | undefined;
const key = import.meta.env['VITE_SUPABASE_ANON_KEY'] as string | undefined;
if (url === undefined || key === undefined) throw new Error('VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY are required: see .env.example');

/** A dead connection would otherwise hold a request, and its spinner, for minutes. */
const REQUEST_TIMEOUT_MS = 12_000;
/** The assistant thinks for twenty seconds at most, and says so itself. */
const ASSISTANT_TIMEOUT_MS = 30_000;

/** The limit holds for the reads too, which bring a signal of their own to be cancelled with. By hand, because phones from 2023 lack `AbortSignal.any`. */
function limitedFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const limit = new AbortController();
  const stop = () => { limit.abort(); };
  const address = input instanceof Request ? input.url : String(input);
  setTimeout(stop, address.includes('/functions/v1/') ? ASSISTANT_TIMEOUT_MS : REQUEST_TIMEOUT_MS);
  if (init?.signal?.aborted === true) stop();
  init?.signal?.addEventListener('abort', stop);
  return fetch(input, { ...init, signal: limit.signal });
}

export const supabase = createClient<Database>(url, key, {
  auth: { storageKey: AUTH_STORAGE_KEY, flowType: 'pkce' },
  // TanStack Query already tries again, and knows when it did. Two layers would multiply the waits.
  db: { retry: false },
  global: { fetch: limitedFetch },
});

/** Where one of our servers listens. */
export const functionUrl = (path: string) => `${url}/functions/v1/${path}`;

/** The ways to sign in that are switched on in the project, by name. */
export async function enabledProviders(): Promise<ReadonlyMap<string, boolean>> {
  const answer = await fetch(`${String(url)}/auth/v1/settings`, { headers: { apikey: String(key) }, signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  const { external } = (await answer.json()) as { external: Record<string, boolean> };
  return new Map(Object.entries(external));
}
