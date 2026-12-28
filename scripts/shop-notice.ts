// `pnpm shop:notice <address> <key> <what> [number]`: sends a made-up order to the local app, signed as Shopify signs it.
// The address and the key are the ones of the screen that connects a shop. No real shop takes part, and it never leaves this computer.

import { existsSync } from 'node:fs';

import { fulfillment, shopOrder, signedNotice } from '../supabase/functions/_shared/shop/__tests__/sample.ts';

const WHATS = ['created', 'sent', 'arrived', 'cancelled', 'returned', 'test', 'false'] as const;
type What = (typeof WHATS)[number];
const USAGE = `Usage: pnpm shop:notice <address> <key> ${WHATS.join('|')} [number]`;

/** The order as it would be right after that happened. */
export function orderAfter(what: What, number: number, now: Date): Record<string, unknown> {
  const [day, at] = [new Date(now.getTime() - 86_400_000).toISOString(), now.toISOString()];
  const order = shopOrder({ id: 5_500_000_000 + number, order_number: number, name: `#${String(number)}`, created_at: day, updated_at: what === 'created' ? day : at });
  const sent = { fulfillment_status: 'fulfilled', fulfillments: [fulfillment(at, what === 'arrived' ? 'delivered' : null)] };
  if (what === 'sent' || what === 'arrived') return { ...order, ...sent };
  if (what === 'returned') return { ...order, ...sent, financial_status: 'refunded', current_total_price: '0.00', refunds: [{ created_at: at }] };
  return { ...order, ...(what === 'cancelled' && { cancelled_at: at }), ...(what === 'test' && { test: true }) };
}

export function noticeOf(argv: readonly string[], url: string, now: Date): Request {
  const [address = '', key = '', given = '', number = '1041'] = argv;
  const what = WHATS.find((one) => one === given);
  if (!/^[0-9a-f]{32}$/.test(address) || key === '' || what === undefined || !/^[1-9]\d{0,8}$/.test(number)) throw new Error(USAGE);
  if (new URL(url).hostname !== '127.0.0.1') throw new Error('Made-up orders only go to the local app');
  return signedNotice(`${url}/functions/v1`, address, what === 'false' ? `not ${key}` : key, what === 'created' || what === 'test' ? 'orders/create' : 'orders/updated', orderAfter(what, Number(number), now));
}

if (import.meta.main) {
  if (existsSync('.env.local')) process.loadEnvFile('.env.local');
  try {
    const answer = await fetch(noticeOf(process.argv.slice(2), process.env['VITE_SUPABASE_URL'] ?? '', new Date()));
    console.log(`The app answered ${String(answer.status)}.`);
  } catch (error) {
    console.error((error as Error).message);
    process.exitCode = 1;
  }
}
