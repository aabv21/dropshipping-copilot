import type { AdRow, CampaignRow } from '../campaigns/useCampaign.ts';
import type { CheckRow } from '../market/useChecks.ts';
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
