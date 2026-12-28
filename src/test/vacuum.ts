import type { CheckRow } from '../market/useChecks.ts';
import type { OrderRow } from '../orders/useOrders.ts';
import { profile } from './profile.ts';
import { checkRow, entryRow, fakeServer, orderRow, seenRow, testRow } from './server.ts';

export const VACUUM = { id: 'p-vacuum', name: 'Aspiradora portátil para carro' };

/** The product of the approved screens: worth testing, and each order may cost up to $ 46.021 in ads. */
export function withVacuum(check: Partial<Omit<CheckRow, 'products'>> = {}) {
  const server = fakeServer(profile);
  server.products = [VACUUM];
  server.checks = [checkRow({
    product_id: VACUUM.id, name_there: 'Portable car vacuum', niche: 'car', q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'yes', q_permit: 'no', q_brand: 'no',
    price: 119_900, cost: 27_000, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88, ...check,
  })];
  server.seen = [
    { source: 'trends_origin', country: 'US', trend: 'up' }, { source: 'trends_here', country: 'CO', trend: 'same' }, { source: 'amazon', country: 'US', rank: 'listed' },
    { source: 'tiktok', country: 'US', found: true }, { source: 'offers_here', country: 'CO', offers: 19, low: 74_900, high: 129_900 }, { source: 'ads_here', country: 'CO', ads: 4 },
  ].map((row) => seenRow({ product_id: VACUUM.id, day: '2026-12-19', ...row }));
  return server;
}

export const spent = (amount_minor: number, day = '2026-12-23') => entryRow({ amount_minor, day, product_id: VACUUM.id });
export const placed = (day: string, row: Partial<OrderRow> = {}) => orderRow({ product_id: VACUUM.id, amount_minor: 119_900, placed_on: day, ...row });

/** The test of the approved screens: 7 orders and $ 126.000 in four days. */
export function running(check = {}) {
  const server = withVacuum(check);
  server.tests = [testRow({ id: 'now' })];
  server.orders = ['2026-12-20', '2026-12-21', '2026-12-21', '2026-12-22', '2026-12-22', '2026-12-23', '2026-12-23'].map((day) => placed(day));
  server.entries = [spent(35_000, '2026-12-20'), spent(35_000, '2026-12-21'), spent(30_000, '2026-12-22'), spent(26_000)];
  return server;
}
