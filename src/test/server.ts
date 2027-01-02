import { vi } from 'vitest';

import type { Asked, DraftAsked, DraftReply, PhotoAsked, PhotoReply, Reply } from '../../supabase/functions/_shared/assistant/types.ts';
import { toMain } from '../../supabase/functions/_shared/ledger.ts';
import type { MetaAsk, MetaReply } from '../../supabase/functions/_shared/meta/attend.ts';
import type { TestEntry } from '../../supabase/functions/_shared/outcome.ts';
import { rateFor } from '../../supabase/functions/_shared/rates.ts';
import type { AdRow, CampaignRow } from '../campaigns/useCampaign.ts';
import type { EntryArgs, EntryRow } from '../ledger/useEntries.ts';
import type { LessonRow } from '../lessons/useLessons.ts';
import type { IdeaList } from '../market/ideas.ts';
import type { CheckRow, SeenRow } from '../market/useChecks.ts';
import type { PhotoRow } from '../market/usePhoto.ts';
import type { ApartRow, MetaAdRow, MetaDayRow, MetaRow } from '../meta/useMeta.ts';
import type { NoticeRow } from '../notices/useNotices.ts';
import type { OrderArgs, OrderRow } from '../orders/useOrders.ts';
import type { Product } from '../products/useProducts.ts';
import type { Profile } from '../profile/useProfile.ts';
import type { NumberRow, SaleRow, ShopProductRow } from '../shop/useSales.ts';
import type { ShopRow } from '../shop/useShop.ts';
import type { TimeRow } from '../time/useTime.ts';
import type { CorrectionRow, TestRow } from '../trials/useTests.ts';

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

/** An order as the database keeps it: placed today, unless it says otherwise. */
export const orderRow = (row: Partial<OrderRow> = {}): OrderRow => ({
  id: crypto.randomUUID(), product_id: 'p-brush', units: 1, amount_minor: 89_900, state: 'placed', placed_on: '2026-12-23',
  shipped_on: null, delivered_on: null, returned_on: null, cancelled_on: null, note: null, campaign_id: null, ad_number: null, shop_number: null, supplier_number: null, ...row,
});

/** A product being checked, with nothing found out yet. Its name comes from the product. */
export const checkRow = (row: Partial<Omit<CheckRow, 'products'>> = {}): Omit<CheckRow, 'products'> => ({
  product_id: 'p-brush', name_there: null, niche: 'pets', origin: 'US', q_video: null, q_home: null, q_price: null, q_big: null, q_parts: null, q_permit: null, q_brand: null,
  permit: null, price: null, cost: null, fees: null, shipping: null, back: null, arrives: null, resells: true, dismissed_on: null, dismissed_why: null, ...row,
});

/** Something seen on a page. */
export const seenRow = (row: Partial<SeenRow> = {}): SeenRow => ({
  product_id: 'p-brush', source: 'ads_here', country: 'CO', day: '2026-12-23', trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row,
});

/** A product being tested since Sunday, unless it says otherwise. */
export const testRow = (row: Partial<TestRow> = {}): TestRow => ({
  id: crypto.randomUUID(), product_id: 'p-vacuum', loss_limit: 210_000, daily: 35_000, started_on: '2026-12-20', stopped_on: null, verdict: 'test',
  reason: null, reason_note: null, own_budget: null, ads_complete_to: null, price: null, ...row,
});

/** Something learned today: a reminder about every product, unless it says otherwise. */
export const lessonRow = (row: Partial<LessonRow> = {}): LessonRow => ({
  id: crypto.randomUUID(), kind: 'reminder', niche: null, price_from: null, points: 0, text: 'Con calma.', other_way: '', source: 'correction', reason: null, state: 'active', created_at: '2026-12-23T08:00:00Z', ...row,
});

/** A notice of today that nobody has seen. */
export const noticeRow = (row: Partial<NoticeRow> = {}): NoticeRow => ({
  key: crypto.randomUUID(), kind: 'late', test_id: null, day: '2026-12-23', n: null, guessed: false, created_at: '2026-12-23T08:00:00', seen_at: null, ...row,
});

/** What cancelling an entry adds. */
export const reversal = (entry: EntryRow, row: Partial<EntryRow> = {}): EntryRow =>
  ({ ...entry, id: crypto.randomUUID(), amount_minor: -entry.amount_minor, main_minor: -entry.main_minor, reverses: entry.id, replaces: null, created_at: new Date().toISOString(), ...row });

/** What the shop said of an order, made today and already in the accounts, unless it says otherwise. */
export const saleRow = (number: number, row: Partial<SaleRow> = {}): SaleRow => ({
  shop_order: String(5_500_000_000 + number), number, name: String(number), day: '2026-12-23', currency: 'COP', state: 'placed', waits: null, like_order: null, lines: [], ...row,
});

/** A shop that has an address and nothing else yet. */
export const shopRow = (row: Partial<ShopRow> = {}): ShopRow => ({
  address: 'a1b2c3d4'.repeat(4), domain: null, since: '2026-12-23T15:00:00Z', created_told_at: null, updated_told_at: null, last_at: null, refused_at: null, has_key: false, ...row,
});

/** An ad account in pesos that was read today at 10:20. */
export const metaRow = (row: Partial<MetaRow> = {}): MetaRow => ({
  has_key: true, key_ends_on: null, account: '1111', account_name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', since: '2026-12-01', read_at: '2026-12-23T15:20:00Z', trouble: null, trouble_at: null, ...row,
});
/** An ad of Meta that nobody has said what it is. */
export const metaAdRow = (row: Partial<MetaAdRow> = {}): MetaAdRow => ({ meta_ad: '120001', name: 'Promo de diciembre', place: null, product_id: null, ad_number: null, ...row });
/** What it spent today, in pesos. */
export const metaDayRow = (row: Partial<MetaDayRow> = {}): MetaDayRow => {
  const amount = row.amount_minor ?? 12_000;
  return { meta_ad: '120001', day: '2026-12-23', amount_minor: amount, currency: 'COP', main_minor: amount, chats: 0, clicks: 0, ...row };
};

interface ImportedOrder { id: string; number: string | null; supplier_number: string | null; product: string; units: number; amount: number; day: string; state: OrderRow['state']; state_day: string; shipping: number | null }

/**
 * The database as the real client sees it, for one person. `online` cuts the connection, `delay` makes it slow (in ms), `ratesFail` breaks
 * the dollar rate, `loseAnswer` does what the next request asks but cuts the connection before saying so, and `readsHang` leaves every
 * read waiting, like a wifi with no way out.
 */
export function fakeServer(profile: Profile, rates: { day: string; rate: number }[] = []) {
  const server = { profile: { ...profile }, online: true, delay: 0, ratesFail: false, signedInLongAgo: false, code: '123456', calls: [] as Call[],
    entries: [] as EntryRow[], orders: [] as OrderRow[], products: [] as Product[], time: [] as TimeRow[],
    checks: [] as Omit<CheckRow, 'products'>[], seen: [] as SeenRow[], ideas: [] as IdeaList[], photos: [] as PhotoRow[], tests: [] as TestRow[], corrections: [] as CorrectionRow[], lessons: [] as LessonRow[], notices: [] as NoticeRow[], campaigns: [] as CampaignRow[], /** The orders that the shop told, and not only a supplier. */ fromShop: new Set<string>(), /** The one that tells its sales, and the key it was given. */ shop: null as ShopRow | null, shopKey: null as string | null, /** Every order it told. */ sales: [] as SaleRow[], shopProducts: [] as ShopProductRow[], shopNumbers: [] as NumberRow[], /** The ad account, its ads and what each one spent. */ meta: null as MetaRow | null, metaAds: [] as MetaAdRow[], metaDays: [] as MetaDayRow[], /** The days when Meta says more than was written, and what isn't in the ledger yet. */ metaApart: [] as ApartRow[], metaPending: [] as Pick<TestEntry, 'day' | 'main_minor' | 'product_id'>[], /** What our server answers after asking Meta. */ askMeta: (() => ({ kind: 'no', why: 'failed' })) as (asked: MetaAsk) => MetaReply | Promise<MetaReply>, /** The addresses of the devices that get them. */ devices: [] as string[], photosFail: false, premium: false,
    /** Off, as the app is by default. */ assistant: { is_on: false, used: 0, most: 100, again_on: null as string | null, drafts_used: 0, drafts_most: 2, drafts_again_on: null as string | null, photos_used: 0, photos_most: 10, photos_again_on: null as string | null }, /** What the assistant says to each message. */ assist: (() => ({ kind: 'refused' })) as (asked: Asked) => Reply | Promise<Reply>, /** The ads it writes. */ write: (() => ({ kind: 'refused' })) as (asked: DraftAsked) => DraftReply | Promise<DraftReply>, /** What it sees in a photo. */ see: (() => ({ kind: 'refused' })) as (asked: PhotoAsked) => PhotoReply | Promise<PhotoReply>,
    loseAnswer: false, readsHang: false };

  const record = (args: EntryArgs, replaces: string | null = null) => {
    if (args.p_type === 'sale' || (args.p_type === 'refund' && args.p_order !== undefined)) return refused('belongs_to_order');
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
    if (entry.order_id !== null && (entry.type === 'sale' || entry.type === 'refund')) return refused('belongs_to_order');
    if (server.entries.some(({ reverses }) => reverses === id)) {
      if (server.entries.find(({ replaces }) => replaces === id)?.id !== args.p_id) return refused('already_corrected');
    } else server.entries.push(reversal(entry));
    return args.p_id === undefined ? done() : record(args as EntryArgs, id);
  };

  const syncOrder = (order: OrderRow) => {
    const days = { sale: order.delivered_on, refund: order.delivered_on === null ? null : order.returned_on };
    for (const type of ['sale', 'refund'] as const) {
      const live = server.entries.find((row) => row.type === type && row.order_id === order.id && row.reverses === null && !server.entries.some(({ reverses }) => reverses === row.id));
      if (live === undefined ? days[type] === null : live.day === days[type] && live.amount_minor === order.amount_minor) continue;
      if (live !== undefined) server.entries.push(reversal(live));
      if (days[type] !== null) server.entries.push(entryRow({ type, day: days[type], amount_minor: order.amount_minor, product_id: order.product_id, order_id: order.id, replaces: live?.id ?? null }));
    }
  };
  const moveOrder = (id: string, state: OrderRow['state'], day: string) => {
    const order = server.orders.find((row) => row.id === id);
    if (order === undefined) return refused('not_found');
    Object.assign(order, {
      state,
      shipped_on: state === 'placed' ? null : state === 'shipped' ? day : order.shipped_on,
      delivered_on: state === 'delivered' ? day : state === 'returned' ? order.delivered_on : null,
      returned_on: state === 'returned' ? day : null,
      cancelled_on: state === 'cancelled' ? day : null,
    });
    syncOrder(order);
    return done();
  };
  const daysOf = (row: OrderRow) => [row.shop_number, row.state, row.placed_on, row.shipped_on, row.delivered_on, row.returned_on, row.cancelled_on].join();
  /** One order, and those of its parcel. */
  const moveParcel = (id: string, state: OrderRow['state'], day: string) => {
    const order = server.orders.find((row) => row.id === id);
    const rest = order === undefined || order.shop_number === null ? [] : server.orders.filter((row) => row !== order && daysOf(row) === daysOf(order));
    rest.forEach((row) => { moveOrder(row.id, state, day); });
    return moveOrder(id, state, day);
  };
  const enterSale = (sale: SaleRow) => {
    sale.lines.forEach(({ product, units, amount }) => {
      const product_id = server.shopProducts.find(({ shop_product }) => shop_product === product)?.product_id ?? '';
      if (!server.orders.some((row) => row.shop_number === sale.name && row.product_id === product_id)) server.orders.push(orderRow({ product_id, units, amount_minor: amount, placed_on: sale.day, shop_number: sale.name }));
    });
    Object.assign(sale, { waits: null, like_order: null });
  };
  const tellProduct = ({ p_shop_product: id, p_product: product_id }: { p_shop_product: string; p_product: string }) => {
    server.shopProducts = server.shopProducts.map((row) => (row.shop_product === id ? { ...row, product_id } : row));
    const isKnown = ({ product }: SaleRow['lines'][number]) => server.shopProducts.some(({ shop_product, product_id: known }) => shop_product === product && known !== null);
    const entered = server.sales.filter(({ waits, lines }) => waits === 'product' && lines.every(isKnown));
    entered.forEach(enterSale);
    return json(entered.length);
  };
  const tellSame = ({ p_shop_order: id, p_is_same: isSame }: { p_shop_order: string; p_is_same: boolean }) => {
    const sale = server.sales.find(({ shop_order, waits }) => shop_order === id && waits === 'same');
    if (sale === undefined) return refused('not_found');
    if (isSame) server.orders = server.orders.map((row) => (row.id === sale.like_order ? { ...row, shop_number: sale.name } : row));
    enterSale(sale);
    return done();
  };
  /** Each new order as it was when it was sent, to know whether something changed it since. */
  const asSent = new Map<string, string>();
  const saveOrder = (args: OrderArgs) => {
    const said = { product_id: args.p_product, units: args.p_units, amount_minor: args.p_amount, placed_on: args.p_placed_on, note: args.p_note ?? null, campaign_id: args.p_campaign ?? null, ad_number: args.p_ad ?? null };
    let order = server.orders.find(({ id }) => id === args.p_id);
    if (args.p_state !== undefined && order !== undefined && JSON.stringify(order) !== asSent.get(args.p_id)) return refused('already_saved');
    if (order === undefined) server.orders.push(order = orderRow({ id: args.p_id }));
    Object.assign(order, said);
    if (args.p_state !== undefined) {
      const moved = moveOrder(args.p_id, args.p_state as OrderRow['state'], args.p_state_day ?? '');
      asSent.set(args.p_id, JSON.stringify(order));
      return moved;
    }
    syncOrder(order);
    return done();
  };
  /** What `import_orders` does with each one. Its limits and its days are checked in the tests of the database. */
  const importOrder = (row: ImportedOrder, isShop: boolean) => {
    const ahead = { placed: ['shipped', 'delivered', 'returned', 'cancelled'], shipped: ['delivered', 'returned', 'cancelled'], delivered: ['returned'], returned: [], cancelled: [] } as Record<OrderRow['state'], string[]>;
    const same = server.orders.filter(({ id }) => id === row.id);
    // By its number: its own product in the file of the shop, and the whole parcel in the one of a supplier.
    const known = same.length > 0 ? same : server.orders.filter(({ id, shop_number, product_id }) => row.number !== null && shop_number === row.number && (isShop ? product_id === row.product : server.fromShop.has(id)));
    const about = known.length > 0 ? known : [orderRow({ id: row.id, product_id: row.product, units: row.units, amount_minor: row.amount, placed_on: row.day, shop_number: row.number })];
    if (known.length === 0) server.orders.push(...about);
    about.filter(({ id }) => id === row.id).forEach((order) => { order.supplier_number = row.supplier_number ?? order.supplier_number; });
    if (isShop) about.forEach(({ id }) => { server.fromShop.add(id); });
    const moved = about.filter(({ state }) => ahead[state].includes(row.state));
    const isBehind = moved.length === 0 && about.some(({ state }) => state !== row.state);
    moved.forEach(({ id }) => { moveOrder(id, row.state, row.state_day); });
    const [first] = about;
    const shipping = first === undefined || about.some(({ id }) => server.entries.some(({ order_id, type }) => order_id === id && type === 'shipping')) ? null : row.shipping;
    if (first !== undefined && shipping !== null) server.entries.push(entryRow({ type: 'shipping', day: row.day, amount_minor: shipping, main_minor: shipping, order_id: first.id, product_id: first.product_id }));
    return { id: row.id, shipping, done: known.length === 0 ? 'saved' : moved.length > 0 || shipping !== null ? 'moved' : isBehind ? 'stays' : 'kept' };
  };
  const importOrders = ({ p_orders, p_is_shop, p_look }: { p_orders: ImportedOrder[]; p_is_shop: boolean; p_look: boolean }) => {
    const before = structuredClone({ orders: server.orders, entries: server.entries, fromShop: server.fromShop });
    const told = p_orders.map((row) => importOrder(row, p_is_shop));
    if (p_look) Object.assign(server, before);
    return json(told);
  };
  const findOrders = (search: URLSearchParams) => {
    const [from = '', to = ''] = search.get('or')?.match(/\d{4}-\d\d-\d\d/g) ?? [];
    const number = search.get('shop_number');
    if (number !== null) return server.orders.filter(({ shop_number }) => number === `eq.${String(shop_number)}`);
    const products = search.get('product_id');
    if (products !== null) return server.orders.filter((order) => products.includes(order.product_id) && order.placed_on >= (search.get('placed_on')?.slice(4) ?? ''));
    return server.orders.filter((order) => (search.has('id') ? search.get('id') === `eq.${order.id}`
      : search.has('state') ? search.get('state')?.includes(order.state)
        : [order.placed_on, order.delivered_on, order.returned_on, order.cancelled_on].some((day) => day !== null && day >= from && day <= to)));
  };
  const page = (found: readonly unknown[], search: URLSearchParams) => {
    const start = Number(search.get('offset') ?? 0);
    const rows = found.slice(start, start + Math.min(MAX_ROWS, Number(search.get('limit') ?? MAX_ROWS)));
    return json(rows, 200, { 'content-range': `${String(start)}-${String(start + rows.length - 1)}/${String(found.length)}` });
  };

  const answer = (input: string | URL | Request, init?: RequestInit) => {
    if (!server.online) return Promise.reject(new TypeError('Failed to fetch'));
    const { pathname: path, searchParams } = new URL(input instanceof Request ? input.url : input);
    const method = init?.method ?? 'GET';
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
    server.calls.push({ method, path, body });
    if (path === '/rest/v1/profiles') {
      // With nothing to change, the real one changes no row, and there is none to give back.
      if (method === 'PATCH' && Object.keys(body ?? {}).length === 0) return Promise.resolve(json({ code: 'PGRST116', message: 'no rows' }, 406));
      if (method === 'PATCH') Object.assign(server.profile, body);
      return Promise.resolve(json(server.profile));
    }
    const [from = '', to = '', before] = ['gte', 'lte', 'lt.'].map((test) => searchParams.getAll('day').find((day) => day.startsWith(test))?.split('.')[1]);
    if (path === '/rest/v1/time_entries') {
      const one = searchParams.get('id')?.slice(3);
      if (method === 'DELETE') server.time = server.time.filter(({ id }) => id !== one);
      if (method !== 'POST') return Promise.resolve(method === 'DELETE' ? done() : page(server.time.filter(({ id, day }) => (one === undefined ? day >= from && day <= to : id === one)), searchParams));
      const row = body as TimeRow;
      if (server.time.some(({ id }) => id === row.id)) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
      server.time.push(row);
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/ledger_entries') {
      const order = searchParams.get('order_id');
      const products = searchParams.get('product_id');
      if (products !== null) return Promise.resolve(page(server.entries.filter((row) => row.product_id !== null && products.includes(row.product_id) && row.day >= from), searchParams));
      return Promise.resolve(page(server.entries.filter((row) => (order === null ? row.day >= from && row.day <= to : row.order_id !== null && order.includes(row.order_id))), searchParams));
    }
    if (path === '/rest/v1/orders') return Promise.resolve(page(findOrders(searchParams), searchParams));
    if (path === '/rest/v1/rpc/save_order') return Promise.resolve(saveOrder(body as OrderArgs));
    if (path === '/rest/v1/rpc/set_order_state') {
      const move = body as { p_order_id: string; p_state: OrderRow['state']; p_day: string; p_from?: OrderRow['state'] };
      const now = server.orders.find(({ id }) => id === move.p_order_id);
      const since = now && { placed: move.p_day, shipped: now.shipped_on, delivered: now.delivered_on, returned: now.returned_on, cancelled: now.cancelled_on }[move.p_state];
      if (move.p_from !== undefined && now !== undefined && now.state !== move.p_from && !(now.state === move.p_state && since === move.p_day)) return Promise.resolve(refused('moved_elsewhere'));
      return Promise.resolve(moveParcel(move.p_order_id, move.p_state, move.p_day));
    }
    if (path === '/rest/v1/rpc/import_orders') return Promise.resolve(importOrders(body as Parameters<typeof importOrders>[0]));
    if (path === '/rest/v1/shops') return Promise.resolve(json(server.shop === null ? [] : [server.shop]));
    if (path === '/rest/v1/shop_orders') return Promise.resolve(page(server.sales.filter(({ waits, day }) => (searchParams.has('waits') ? waits !== null : day >= from)), searchParams));
    if (path === '/rest/v1/shop_products') return Promise.resolve(page(server.shopProducts, searchParams));
    if (path === '/rest/v1/rpc/shop_row') return Promise.resolve(json(server.shopNumbers));
    if (path === '/rest/v1/rpc/tell_product') return Promise.resolve(tellProduct(body as Parameters<typeof tellProduct>[0]));
    if (path === '/rest/v1/rpc/tell_same') return Promise.resolve(tellSame(body as Parameters<typeof tellSame>[0]));
    if (path === '/rest/v1/rpc/not_sales') {
      const { p_numbers: told } = body as { p_numbers: number[] };
      server.shopNumbers = server.shopNumbers.map((row) => (told.includes(row.number) ? { ...row, state: 'no_sale' } : row));
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/rpc/open_shop') return Promise.resolve(server.premium ? json((server.shop ??= shopRow()).address) : refused('premium_only'));
    if (path === '/rest/v1/rpc/save_shop_key') {
      const { p_key: key } = body as { p_key: string };
      if (!/^[!-~]{8,200}$/.test(key.trim())) return Promise.resolve(refused('bad_key'));
      if (server.shop === null) return Promise.resolve(refused('not_found'));
      server.shop = { ...server.shop, has_key: true, refused_at: null, ...(server.shopKey !== key.trim() && { created_told_at: null, updated_told_at: null }) };
      server.shopKey = key.trim();
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/rpc/close_shop') {
      server.shop = server.shopKey = null;
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/meta_links') return Promise.resolve(json(server.meta === null ? [] : [server.meta]));
    if (path === '/rest/v1/meta_ads') return Promise.resolve(page(server.metaAds, searchParams));
    if (path === '/rest/v1/meta_days') return Promise.resolve(page(server.metaDays.filter(({ day, meta_ad: ad }) => day >= from && (before === undefined || day < before) && (!searchParams.has('meta_ads.place') || server.metaAds.some((one) => one.meta_ad === ad && one.place === null))), searchParams));
    if (path === '/rest/v1/rpc/meta_apart') return Promise.resolve(json(server.metaApart));
    if (path === '/rest/v1/rpc/meta_pending') return Promise.resolve(page(server.metaPending, searchParams));
    if (path === '/rest/v1/rpc/place_meta_ads') {
      const { p_ads: ads, p_place: place, p_product: product_id = null, p_number: ad_number = null } = body as { p_ads: string[]; p_place: MetaAdRow['place']; p_product?: string; p_number?: number };
      server.metaAds = server.metaAds.map((row) => (ads.includes(row.meta_ad) ? { ...row, place, product_id, ad_number } : row));
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/rpc/tell_meta_days') {
      const { p_product: product, p_days: days } = body as { p_product: string | null; p_days: string[] };
      server.metaApart = server.metaApart.filter((row) => row.product_id !== product || !days.includes(row.day));
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/rpc/close_meta') {
      server.meta = null;
      return Promise.resolve(done());
    }
    if (path === '/functions/v1/meta') return Promise.resolve(server.askMeta(body as MetaAsk)).then((reply) => json(reply));
    if (path === '/rest/v1/rpc/has_premium') return Promise.resolve(json(server.premium));
    if (path === '/rest/v1/rpc/assistant_status') return Promise.resolve(json(server.assistant));
    if (path === '/functions/v1/photo') return Promise.resolve(server.see(body as PhotoAsked)).then((reply) => json(reply));
    if (path === '/functions/v1/draft') return Promise.resolve(server.write(body as DraftAsked)).then((reply) => json(reply));
    if (path === '/functions/v1/ask') return Promise.resolve(server.assist(body as Asked)).then((reply) => json(reply));
    if (path === '/rest/v1/rpc/add_entry') return Promise.resolve(record(body as EntryArgs));
    if (path === '/rest/v1/rpc/correct_entry') return Promise.resolve(correct(body as { p_entry_id: string }));
    if (path === '/rest/v1/product_checks') {
      const named = (row: Omit<CheckRow, 'products'>) => ({ ...row, products: { name: server.products.find(({ id }) => id === row.product_id)?.name ?? '' } });
      if (method === 'GET') return Promise.resolve(page(server.checks.map(named), searchParams));
      const change = body as Partial<CheckRow>;
      const id = method === 'POST' ? change.product_id : searchParams.get('product_id')?.slice(3);
      let row = server.checks.find(({ product_id }) => product_id === id);
      if (row === undefined && method === 'POST') server.checks.unshift(row = checkRow());
      return Promise.resolve(row === undefined ? json({ code: 'PGRST116', message: 'no rows' }, 406) : json(named(Object.assign(row, change))));
    }
    if (path === '/rest/v1/observations') {
      if (method === 'GET') return Promise.resolve(page(server.seen.filter(({ day }) => day >= from), searchParams));
      const rows = body as SeenRow[];
      const key = ({ product_id, source, country, day }: SeenRow) => [product_id, source, country, day].join();
      server.seen = [...server.seen.filter((old) => !rows.some((row) => key(row) === key(old))), ...rows];
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/idea_lists') {
      if (method === 'GET') return Promise.resolve(page(server.ideas, searchParams));
      if (method === 'POST' && !searchParams.has('on_conflict') && server.ideas.some(({ page, day }) => page === (body as IdeaList).page && day === (body as IdeaList).day)) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
      const list = method === 'POST' ? body as IdeaList : { page: searchParams.get('page')?.slice(3), day: searchParams.get('day')?.slice(3) };
      server.ideas = [...server.ideas.filter((old) => old.page !== list.page || old.day !== list.day), ...(method === 'POST' ? [list as IdeaList] : [])];
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/product_tests') {
      if (method === 'GET') return Promise.resolve(page(server.tests, searchParams));
      if (method === 'PATCH') {
        const row = server.tests.find(({ id }) => id === searchParams.get('id')?.slice(3));
        if (row === undefined) return Promise.resolve(json({ code: 'PGRST116', message: 'no rows' }, 406));
        const changed = { ...row, ...(body as Partial<TestRow>) };
        if (changed.stopped_on === null && (changed.reason !== null || changed.reason_note !== null || changed.own_budget !== null)) return Promise.resolve(json({ code: '23514', message: 'check' }, 400));
        return Promise.resolve(json(Object.assign(row, changed)));
      }
      const { snapshot, ...started } = body as TestRow & { snapshot: { costs: { price: number | null } } | undefined };
      if (snapshot === undefined) return Promise.resolve(json({ code: '23514', message: 'check' }, 400));
      if (server.tests.some(({ id }) => id === started.id)) return Promise.resolve(new Response(null, { status: 201 }));
      if (server.tests.some((other) => other.product_id === started.product_id && (other.stopped_on === null || other.started_on === started.started_on))) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
      server.tests.unshift(testRow({ ...started, price: snapshot.costs.price }));
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/campaigns') {
      if (method === 'GET') return Promise.resolve(page(server.campaigns, searchParams));
      const row = body as Omit<CampaignRow, 'ads'>;
      const now = server.campaigns.find(({ id }) => id === row.id);
      if (now === undefined) server.campaigns.unshift({ ...row, ads: [] });
      else Object.assign(now, row);
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/ads') {
      for (const { campaign_id: id, ...ad } of body as (AdRow & { campaign_id: string })[]) {
        const campaign = server.campaigns.find((one) => one.id === id);
        if (campaign === undefined) return Promise.resolve(json({ code: '23503', message: 'no campaign' }, 409));
        campaign.ads = [...campaign.ads.filter(({ number }) => number !== ad.number), ad].sort((a, b) => a.number - b.number);
      }
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/rpc/save_push') {
      server.devices.push((body as { p_endpoint: string }).p_endpoint);
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/push_devices') {
      const one = searchParams.get('endpoint')?.slice(3);
      const isMeant = (endpoint: string) => searchParams.get('endpoint') === 'neq.' || endpoint === one;
      if (method === 'GET') return Promise.resolve(json(server.devices.filter(isMeant).map((endpoint) => ({ endpoint }))));
      server.devices = server.devices.filter((endpoint) => !isMeant(endpoint));
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/rpc/read_notices') return Promise.resolve(json(server.notices));
    if (path === '/rest/v1/notices') {
      const last = searchParams.get('created_at')?.slice(4) ?? '';
      server.notices = server.notices.map((row) => (row.seen_at === null && row.created_at <= last ? { ...row, ...(body as Partial<NoticeRow>) } : row));
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/corrections') {
      const row = body as CorrectionRow;
      if (!server.corrections.some(({ id }) => id === row.id)) server.corrections.push(row);
      return Promise.resolve(new Response(null, { status: 201 }));
    }
    if (path === '/rest/v1/lessons') {
      const one = searchParams.get('id')?.slice(3);
      if (method === 'GET') return Promise.resolve(page(server.lessons, searchParams));
      if (method === 'POST' && !server.lessons.some(({ id }) => id === (body as LessonRow).id)) server.lessons.unshift(lessonRow(body as LessonRow));
      if (method === 'PATCH') server.lessons = server.lessons.map((row) => (row.id === one ? { ...row, ...(body as Partial<LessonRow>) } : row));
      if (method === 'DELETE') server.lessons = server.lessons.filter(({ id }) => id !== one);
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/product_photos') {
      if (server.photosFail) return Promise.resolve(json({ message: 'broken' }, 500));
      const id = method === 'POST' ? (body as PhotoRow).product_id : searchParams.get('product_id')?.slice(3);
      if (method === 'GET') return Promise.resolve(json(server.photos.filter(({ product_id }) => product_id === id)));
      server.photos = server.photos.filter(({ product_id }) => product_id !== id);
      if (method === 'POST' && server.photos.length >= 200) return Promise.resolve(refused('too_many_photos'));
      if (method === 'POST') server.photos.push(body as PhotoRow);
      return Promise.resolve(done());
    }
    if (path === '/rest/v1/products') {
      if (method === 'GET') return Promise.resolve(page(server.products, searchParams));
      if (method === 'PATCH') {
        const id = searchParams.get('id')?.slice(3);
        const { name } = body as Product;
        if (server.products.some((other) => other.id !== id && other.name.toLowerCase() === name.toLowerCase())) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
        server.products = server.products.map((product) => (product.id === id ? { ...product, name } : product));
        return Promise.resolve(done());
      }
      const product = body as Product;
      if (server.products.some(({ name }) => name.toLowerCase() === product.name.toLowerCase())) return Promise.resolve(json({ code: '23505', message: 'duplicate' }, 409));
      if (server.products.length >= 500) return Promise.resolve(refused('too_many_products'));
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
    if (server.readsHang && (init?.method ?? 'GET') === 'GET') {
      await new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => { reject(new DOMException('Aborted', 'AbortError')); }); });
    }
    if (server.delay > 0) await new Promise((resolve) => setTimeout(resolve, server.delay));
    const { loseAnswer } = server;
    const response = await answer(input, init);
    if (!loseAnswer) return response;
    server.loseAnswer = false;
    throw new TypeError('Failed to fetch');
  });
  return server;
}
