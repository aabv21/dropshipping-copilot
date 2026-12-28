import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';

import { Failure } from './assistant/meter.ts';
import type { Fetch } from './assistant/types.ts';

// What a server function checks before it does anything: who is asking, and how much they send.

type Setting = (name: string) => string;

/** Whether the caller knows a secret. When none is set, nobody does. It takes the same time whatever is wrong with it. */
export function isSecret(given: string | null, secret: string): boolean {
  const [one, other] = [Buffer.from(given ?? ''), Buffer.from(secret)];
  return secret !== '' && one.length === other.length && timingSafeEqual(one, other);
}

/** What was sent, or null as soon as it is too big: what it says of its own size may not be true. */
export async function bodyWithin(message: Request | Response, most: number): Promise<Buffer | null> {
  if (Number(message.headers.get('content-length')) > most) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  // Leaving the loop also stops whoever is sending.
  for await (const part of message.body ?? []) {
    size += part.byteLength;
    if (size > most) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** The headers of every answer to the app, or the whole answer when it isn't the app who asks, or it only asks what it may send. */
export function toApp(request: Request, app: string): Record<string, string> | Response {
  if (app === '' || request.headers.get('origin') !== app) return new Response(null, { status: 403 });
  const headers = { 'access-control-allow-origin': app, vary: 'origin' };
  if (request.method === 'OPTIONS') {
    // The app's library adds headers from one version to the next. Only the app gets this far, so it may send the ones it asks for.
    const asked = request.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type, x-client-info';
    return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-headers': asked, 'access-control-allow-methods': 'POST' } });
  }
  return request.method === 'POST' ? headers : new Response(null, { status: 405, headers });
}

/** Who is signed in, or null when nobody is. */
export async function signedInAs(request: Request, setting: Setting, fetch: Fetch, signal: AbortSignal): Promise<string | null> {
  const authorization = request.headers.get('authorization') ?? '';
  if (!authorization.startsWith('Bearer ')) return null;
  const user = await fetch(`${setting('SUPABASE_URL')}/auth/v1/user`, { signal, headers: { apikey: setting('SUPABASE_ANON_KEY'), authorization } });
  if (user.status >= 500) throw new Failure(`session ${String(user.status)}`);
  return user.ok ? (await user.json() as { id: string }).id : null;
}

/** The functions of the database that only the server may use. */
export function asServer(setting: Setting, fetch: Fetch): (name: string, body: object, signal: AbortSignal) => Promise<Response> {
  return (name, body, signal) => {
    const key = setting('SUPABASE_SERVICE_ROLE_KEY');
    return fetch(`${setting('SUPABASE_URL')}/rest/v1/rpc/${name}`, { method: 'POST', signal, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };
}
