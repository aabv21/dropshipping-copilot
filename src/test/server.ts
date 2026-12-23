import { vi } from 'vitest';

import { toMain } from '../../supabase/functions/_shared/ledger.ts';
import { rateFor } from '../../supabase/functions/_shared/rates.ts';
import type { EntryArgs, EntryRow } from '../ledger/useEntries.ts';
import type { Product } from '../products/useProducts.ts';
import type { Profile } from '../profile/useProfile.ts';

interface Call { method: string; path: string; body: unknown }

const json = (body: unknown, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
const done = () => new Response(null, { status: 204 });
const refused = (message: string) => json({ code: 'P0001', message }, 400);

/** The most rows the real database gives in one answer. */
const MAX_ROWS = 1_000;

/** An entry as the database keeps it: 1,000 pesos of ads, unless it says otherwise. */
export function entryRow(row: Partial<EntryRow> = {}): EntryRow {
  const amount = row.amount_minor ?? 1_000;
  return {
    id: crypto.randomUUID(), type: 'ad_spend', day: '2026-12-23', amount_minor: amount, currency: 'COP', rate: null, rate_day: null, rate_source: null,
    main_minor: amount, product_id: null, order_id: null, note: null, reverses: null, replaces: null, created_at: new Date().toISOString(), ...row,
  };
}

/** What cancelling an entry adds. */
export const reversal = (entry: EntryRow, row: Partial<EntryRow> = {}): EntryRow =>
  ({ ...entry, id: crypto.randomUUID(), amount_minor: -entry.amount_minor, main_minor: -entry.main_minor, reverses: entry.id, replaces: null, created_at: new Date().toISOString(), ...row });

/**
 * The database as the real client sees it, for one person. `online` cuts the connection, `delay` makes it slow (in ms), `ratesFail` breaks
 * the dollar rate, and `loseAnswer` does what the next request asks but cuts the connection before saying so.
 */
export function fakeServer(profile: Profile, rates: { day: string; rate: number }[] = []) {
  const server = { profile: { ...profile }, online: true, delay: 0, ratesFail: false, signedInLongAgo: false, code: '123456', calls: [] as Call[],
    entries: [] as EntryRow[], products: [] as Product[], loseAnswer: false };

  const record = (args: EntryArgs, replaces: string | null = null) => {
    const rate = args.p_currency === 'COP' ? null : args.p_rate === undefined ? rateFor(args.p_day, rates) : { day: args.p_day, rate: args.p_rate };
    if (args.p_currency === 'USD' && rate === null) return refused('no_rate');
    const saved = server.entries.find(({ id }) => id === args.p_id);
    if (saved !== undefined) return saved.amount_minor === args.p_amount && saved.type === args.p_type ? done() : refused('already_saved');
    server.entries.push(entryRow({
      id: args.p_id, type: args.p_type as EntryRow['type'], day: args.p_day, amount_minor: args.p_amount, currency: args.p_currency as EntryRow['currency'],
      rate: rate?.rate ?? null, rate_day: rate?.day ?? null, rate_source: rate === null ? null : args.p_rate === undefined ? 'official' : 'own',
      main_minor: toMain({ minor: args.p_amount, currency: args.p_currency as EntryRow['currency'] }, rate?.rate ?? 1),
      product_id: args.p_product ?? null, order_id: args.p_order ?? null, note: args.p_note ?? null, replaces,
    }));
    return done();
  };
  const correct = ({ p_entry_id: id, ...args }: { p_entry_id: string } & Partial<EntryArgs>) => {
    const entry = server.entries.find((row) => row.id === id);
    if (entry === undefined) return refused('not_found');
    if (server.entries.some(({ reverses }) => reverses === id)) {
      if (server.entries.find(({ replaces }) => replaces === id)?.id !== args.p_id) return refused('already_corrected');
    } else server.entries.push(reversal(entry));
    return args.p_id === undefined ? done() : record(args as EntryArgs, id);
  };

  const answer = (input: string | URL | Request, init?: RequestInit) => {
    if (!server.online) return Promise.reject(new TypeError('Failed to fetch'));
    const { pathname: path, searchParams } = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    server.calls.push({ method, path, body });
    if (path === '/rest/v1/profiles') {
      if (method === 'PATCH') Object.assign(server.profile, body);
      return Promise.resolve(json(server.profile));
    }
    if (path === '/rest/v1/ledger_entries') {
      const [from = '', to = ''] = ['gte', 'lte'].map((test) => searchParams.getAll('day').find((day) => day.startsWith(test))?.slice(4));
      const found = server.entries.filter(({ day }) => day >= from && day <= to);
      const start = Number(searchParams.get('offset') ?? 0);
      const page = found.slice(start, start + Math.min(MAX_ROWS, Number(searchParams.get('limit') ?? MAX_ROWS)));
      return Promise.resolve(json(page, 200, { 'content-range': `${String(start)}-${String(start + page.length - 1)}/${String(found.length)}` }));
    }
    if (path === '/rest/v1/rpc/add_entry') return Promise.resolve(record(body as EntryArgs));
    if (path === '/rest/v1/rpc/correct_entry') return Promise.resolve(correct(body as { p_entry_id: string }));
    if (path === '/rest/v1/products') {
      if (method === 'GET') return Promise.resolve(json(server.products));
      const product = body as Product;
      if (server.products.some(({ name }) => name.toLowerCase() === product.name.toLowerCase())) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
      server.products.push(product);
      return Promise.resolve(new Response(null, { status: 201 }));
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
    const { loseAnswer } = server;
    const response = await answer(input, init);
    if (!loseAnswer) return response;
    server.loseAnswer = false;
    throw new TypeError('Failed to fetch');
  });
  return server;
}
