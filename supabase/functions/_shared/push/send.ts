import { type Device, encrypt, type PushKeys, vapid } from './encrypt.ts';
import { say } from './words.ts';

/** One notice for one device, as `take_pushes()` gives it. The name and the amounts come only if the person asked to see them. */
export interface PushRow extends Device {
  endpoint: string; language: string; details: boolean;
  kind: string; product_id: string | null; test_id: string | null; day: string; n: number | null; guessed: boolean;
  name: string | null; spent: number | null; loss_limit: number | null;
}

/** The part of `fetch` this needs. */
type Post = (url: string, init: RequestInit) => Promise<Response>;

/** After a day it isn't news, and it is in the list of the app anyway. */
const KEEP_SECONDS = 86_400;
const PATIENCE_MS = 10_000;

async function send(row: PushRow, keys: PushKeys, post: Post): Promise<'sent' | 'failed' | 'gone'> {
  try {
    const { status } = await post(row.endpoint, {
      method: 'POST',
      // An address that sends us somewhere else is not one of those that were accepted.
      redirect: 'manual',
      signal: AbortSignal.timeout(PATIENCE_MS),
      headers: {
        authorization: await vapid(row.endpoint, keys, new Date()), 'content-type': 'application/octet-stream', 'content-encoding': 'aes128gcm',
        ttl: String(KEEP_SECONDS), urgency: row.kind === 'limit' ? 'high' : 'normal',
      },
      body: await encrypt(JSON.stringify(say(row)), row),
    });
    if (status === 404 || status === 410) return 'gone';
    return status >= 200 && status < 300 ? 'sent' : 'failed';
  } catch {
    return 'failed';
  }
}

/** NOTE: one that fails isn't tried again: it stays in the list of the app. Trying again would need to remember each device's turn. */
export async function sendAll(rows: readonly PushRow[], keys: PushKeys, post: Post): Promise<{ sent: number; failed: number; gone: string[] }> {
  const results = await Promise.all(rows.map((row) => send(row, keys, post)));
  const count = (what: string) => results.filter((result) => result === what).length;
  return { sent: count('sent'), failed: count('failed'), gone: rows.filter((_, index) => results[index] === 'gone').map(({ endpoint }) => endpoint) };
}
