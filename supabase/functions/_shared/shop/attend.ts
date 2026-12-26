import { Buffer } from 'node:buffer';
import { createHmac } from 'node:crypto';

import type { Fetch } from '../assistant/types.ts';
import { asServer, bodyWithin, isSecret } from '../door.ts';
import { readOrder, type ShopOrder } from './order.ts';

// A notice of a shop, from the door to the answer. Anyone can write to the address, so nothing of it is believed before its signature, and
// nothing of what it says about a customer goes further than here.

/** The biggest order that Shopify sends is far from this. */
const MOST_BYTES = 1_000_000;
/** Shopify waits five seconds in all. */
const PATIENCE_MS = 2_000;
const TOPICS = ['orders/create', 'orders/updated'] as const;

type Topic = (typeof TOPICS)[number];
type Outcome = 'taken' | 'test' | 'refused' | 'ignored' | 'failed';
interface Told { address: string; topic: Topic; domain: string | null; number: number | null; /** None when it isn't a sale. */ order: ShopOrder | null }
export interface Deps {
  /** The key it signs with, and whether its sales come in by themselves. */
  keyOf: (address: string) => Promise<{ key: string; takes: boolean } | null>;
  refuse: (address: string) => Promise<void>;
  take: (told: Told) => Promise<Outcome>;
  /** Only how it ended: never the address, the key, or anything of the order. */
  log: (outcome: Outcome) => void;
}

/** Compared as text, because Node reads almost anything as base64. */
const isSigned = (body: Uint8Array, given: string | null, key: string) => isSecret(given, createHmac('sha256', key).update(body).digest('base64'));

function parsed(body: Uint8Array): unknown {
  try { return JSON.parse(Buffer.from(body).toString('utf8')); } catch { return undefined; }
}

export async function attendNotice(request: Request, { keyOf, refuse, take, log }: Deps): Promise<Response> {
  const answer = (status: number, outcome?: Outcome) => {
    if (outcome !== undefined) log(outcome);
    return new Response(null, { status });
  };
  if (request.method !== 'POST') return answer(405);
  const address = /\/shopify\/([0-9a-f]{32})$/.exec(new URL(request.url).pathname)?.[1];
  if (address === undefined) return answer(404);
  try {
    const body = await bodyWithin(request, MOST_BYTES);
    if (body === null) return answer(413, 'refused');
    const shop = await keyOf(address);
    if (shop === null) return answer(404);
    if (!isSigned(body, request.headers.get('x-shopify-hmac-sha256'), shop.key)) {
      await refuse(address).catch(() => undefined);
      return answer(401, 'refused');
    }
    const topic = TOPICS.find((one) => one === request.headers.get('x-shopify-topic'));
    const given = parsed(body);
    // Without premium it is answered too: Shopify removes a notice that nobody answers, and coming back would be starting over.
    if (!shop.takes || topic === undefined || given === undefined) return answer(200, 'ignored');
    const domain = request.headers.get('x-shopify-shop-domain')?.toLowerCase() ?? '';
    const found = readOrder(given);
    return answer(200, await take({
      address, topic, domain: /^[a-z0-9][a-z0-9-]{0,99}\.myshopify\.com$/.test(domain) ? domain : null,
      number: found.is === 'order' ? found.order.number : found.is === 'no_sale' ? found.number : null, order: found.is === 'order' ? found.order : null,
    }));
  } catch {
    // Nothing of the error is written: it may have the address in it. Shopify tries again for four hours.
    return answer(503, 'failed');
  }
}

/** With the database behind it. */
export function handleNotice(request: Request, setting: (name: string) => string, fetch: Fetch): Promise<Response> {
  // One wait for all that is asked of it. It starts with the first question, not while the body arrives.
  let signal: AbortSignal | undefined;
  const server = asServer(setting, fetch);
  const ask = (name: string, body: object) => server(name, body, signal ??= AbortSignal.timeout(PATIENCE_MS));
  const failed = (name: string, { status }: Response) => new Error(`${name} answered ${String(status)}`);
  return attendNotice(request, {
    async keyOf(address) {
      const answer = await ask('shop_key', { p_address: address });
      if (!answer.ok) throw failed('shop_key', answer);
      return (await answer.json() as { key: string; takes: boolean }[])[0] ?? null;
    },
    async refuse(address) { await ask('refuse_shop', { p_address: address }); },
    async take({ address, topic, domain, number, order }) {
      const answer = await ask('take_shop_order', { p_address: address, p_topic: topic, p_domain: domain, p_number: number, p_order: order });
      // It is this order that the database can't take, and it never will: the hole in the numbers says that it is missing.
      if (answer.status === 400 || answer.status === 409) return 'failed';
      if (!answer.ok) throw failed('take_shop_order', answer);
      return await answer.json() as Outcome;
    },
    log(outcome) { console.log(JSON.stringify({ outcome })); },
  });
}
