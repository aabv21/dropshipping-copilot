import type { AdRow, CampaignRow } from '../campaigns/useCampaign.ts';
import type { CheckRow } from '../market/useChecks.ts';
import { entryRow, orderRow, testRow } from './server.ts';
import { withVacuum } from './vacuum.ts';

export const LAMP = { id: 'p-lamp', name: 'Lámpara de luna' };

/** The product of the approved screens of the ads: worth testing, and each order may cost up to $ 25.936 in ads. */
export function withLamp(check: Partial<Omit<CheckRow, 'products'>> = {}) {
  const server = withVacuum({ product_id: LAMP.id, niche: 'home', price: 99_900, cost: 24_000, fees: 4_000, shipping: 14_500, back: 9_000, arrives: 75, ...check });
  server.products = [LAMP];
  server.seen = server.seen.map((row) => ({ ...row, product_id: LAMP.id }));
  return server;
}

/** What the person of the approved screens told about it. */
export const campaignRow = (row: Partial<CampaignRow> = {}): CampaignRow => ({
  id: 'c-lamp', product_id: LAMP.id,
  problem: 'A los niños les cuesta dormir con la luz apagada.', does: 'Da una luz suave para la noche y se carga con cable.',
  seen: 'Con un toque pasa de blanco a naranja.', brings: 'Trae la lámpara, una base de madera y el cable para cargarla.',
  channel: 'whatsapp', on_delivery: true, arrives: '3-5', loss_limit: null, daily: null, ads: [], ...row,
});

/** One of its ads, written by the person and not changed since. */
export const adRow = (row: Partial<AdRow> = {}): AdRow => ({
  number: 1, angle: 'problem', text: 'Lo escribí yo.', title: 'Lámpara de luna', used: true, written_by: 'person',
  proposed: 'Lámpara de luna\nA los niños les cuesta dormir con la luz apagada. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.',
  spent_minor: null, contacts: null, counted_on: null, stopped_on: null, ...row,
});

/**
 * Its test, as in the approved screens: $ 171.000 in three ads up to today, $ 136.000 in the accounts, and nine orders. Six came from the
 * second ad, one from each of the others, and one doesn't say.
 */
export function lampRunning({ ads = {}, campaign = {} }: { ads?: Partial<Record<AdRow['number'], Partial<AdRow>>>; campaign?: Partial<CampaignRow> } = {}) {
  const server = withLamp();
  const counted = { counted_on: '2026-12-23' };
  server.campaigns = [campaignRow({ loss_limit: 210_000, daily: 35_000, ads: [
    adRow({ number: 1, spent_minor: 54_000, contacts: 9, ...counted, ...ads[1] }),
    adRow({ number: 2, angle: 'seen', spent_minor: 88_000, contacts: 14, ...counted, ...ads[2] }),
    adRow({ number: 3, angle: 'trust', spent_minor: 29_000, contacts: 4, ...counted, ...ads[3] }),
  ], ...campaign })];
  server.tests = [testRow({ id: 'c-lamp', product_id: LAMP.id, started_on: '2026-12-19', price: 99_900 })];
  server.orders = [2, 2, 2, 2, 2, 2, 3, 1, null].map((ad, index) => orderRow({
    id: `o-${String(index + 1)}`, product_id: LAMP.id, amount_minor: 99_900, placed_on: `2026-12-${String(19 + (index % 4))}`, campaign_id: ad === null ? null : 'c-lamp', ad_number: ad,
  }));
  server.entries = [35_000, 35_000, 35_000, 31_000].map((amount_minor, index) => entryRow({ product_id: LAMP.id, day: `2026-12-${String(19 + index)}`, amount_minor }));
  return server;
}
