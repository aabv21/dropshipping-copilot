// Sends to each phone the notices that are waiting. The database calls it every fifteen minutes (private.send_pushes).
import { Buffer } from 'node:buffer';
import { timingSafeEqual } from 'node:crypto';

import { type PushRow, sendAll } from '../_shared/push/send.ts';

/** The part of Deno it uses. The rest of the repository runs on Node. */
declare const Deno: { env: { get: (name: string) => string | undefined }; serve: (handler: (request: Request) => Promise<Response>) => void };

const setting = (name: string) => Deno.env.get(name) ?? '';

function isAllowed(given: string | null, secret: string): boolean {
  const [one, other] = [Buffer.from(given ?? ''), Buffer.from(secret)];
  return secret !== '' && one.length === other.length && timingSafeEqual(one, other);
}

/** The database, as the only one who may take what is to be sent. */
function ask(path: string, init: RequestInit): Promise<Response> {
  const key = setting('SUPABASE_SERVICE_ROLE_KEY');
  return fetch(`${setting('SUPABASE_URL')}/rest/v1/${path}`, { ...init, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' } });
}

Deno.serve(async (request) => {
  if (!isAllowed(request.headers.get('x-push-secret'), setting('PUSH_SECRET'))) return new Response(null, { status: 401 });
  const taken = await ask('rpc/take_pushes', { method: 'POST', body: '{}' });
  if (!taken.ok) {
    console.error('the database did not give what is to be sent', taken.status);
    return new Response(null, { status: 502 });
  }
  const keys = { publicKey: setting('PUSH_PUBLIC_KEY'), privateKey: setting('PUSH_PRIVATE_KEY'), contact: setting('PUSH_CONTACT') };
  const { sent, failed, gone } = await sendAll(await taken.json() as PushRow[], keys, fetch);
  // A device where the app was removed, or where the person turned the notices off, says so once.
  for (const endpoint of gone) await ask(`push_devices?endpoint=eq.${encodeURIComponent(endpoint)}`, { method: 'DELETE' });
  // Only how many: no address, no name and no text.
  console.log(JSON.stringify({ sent, failed, gone: gone.length }));
  return Response.json({ sent, failed, gone: gone.length });
});
