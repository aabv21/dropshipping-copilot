import type { Source } from '../../supabase/functions/_shared/decision/facts.ts';
import type { Origin } from '../../supabase/functions/_shared/known.ts';

export type { Origin } from '../../supabase/functions/_shared/known.ts';
export { ORIGINS } from '../../supabase/functions/_shared/niches.ts';

/** The language to look it up in there, when it isn't Spanish. */
export const LANGUAGE = { US: 'en', BR: 'pt', MX: null, ES: null } as const satisfies Record<Origin, string | null>;
const AMAZON = { US: 'com', MX: 'com.mx', BR: 'com.br', ES: 'es' } as const satisfies Record<Origin, string>;

export interface Searched { name: string; nameThere: string | null; origin: Origin }

/** With `%20` for each space: a plus sign is left as it is by some apps, like WhatsApp on an iPhone. */
const link = (page: string, search: Record<string, string>) => `${page}?${new URLSearchParams(search).toString().replaceAll('+', '%20')}`;
/** The search goes in the address itself: words with hyphens between them. */
const inAddress = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word !== '').join('-');

/** Public, free pages, with the product already searched for. */
export function searchLinks({ name, nameThere, origin }: Searched): Record<Source, string> {
  const there = nameThere ?? name;
  // Google Trends compares what is between commas.
  const trends = (geo: string, q: string) => link('https://trends.google.com/trends/explore', { date: 'today 12-m', geo, q: q.replace(/\s*,\s*/g, ' ') });
  return {
    trends_origin: trends(origin, there),
    trends_here: trends('CO', name),
    amazon: link(`https://www.amazon.${AMAZON[origin]}/s`, { k: there }),
    tiktok: link('https://www.tiktok.com/search', { q: there }),
    offers_here: `https://listado.mercadolibre.com.co/${inAddress(name)}`,
    ads_here: link('https://www.facebook.com/ads/library/', { active_status: 'active', ad_type: 'all', country: 'CO', q: name, search_type: 'keyword_unordered' }),
  };
}

/** Who could supply it: abroad by its name there, and here with the words sellers use. */
export function supplierLinks({ name, nameThere }: Searched) {
  const there = nameThere ?? name;
  return {
    aliexpress: link('https://www.aliexpress.com/wholesale', { SearchText: there }),
    alibaba: link('https://www.alibaba.com/trade/search', { SearchText: there }),
    google: link('https://www.google.com/search', { q: `${name} proveedor dropshipping Colombia` }),
  };
}

/** What is starting to sell in the United States, and what is moving here, on public, free pages. */
export const IDEAS = [
  { id: 'tiktok', name: 'TikTok', to: 'https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?region=US' },
  { id: 'amazon', name: 'Amazon', to: 'https://www.amazon.com/gp/movers-and-shakers' },
  { id: 'trends', name: 'Google Trends', to: 'https://trends.google.com/trending?geo=US' },
  { id: 'mercadolibre', name: 'Mercado Libre', to: 'https://tendencias.mercadolibre.com.co/' },
] as const;

/** Where a person turns their ads on and off. */
export const ADS_PAGES = { meta: 'https://adsmanager.facebook.com/', tiktok: 'https://ads.tiktok.com/' } as const;

/** Where Colombia lists what health, beauty and food products are allowed. */
export const INVIMA = 'https://www.invima.gov.co/consulta-registros-sanitarios';

/** WhatsApp with the text already written. The person chooses who gets it. */
export const whatsappLink = (text: string): string => link('https://wa.me/', { text });

/** To the language of that country, or `back` from it. */
export const translateLink = (name: string, origin: Origin, back = false): string => {
  const there = LANGUAGE[origin] ?? 'es';
  return link('https://translate.google.com/', { sl: back ? there : 'es', tl: back ? 'es' : there, text: name, op: 'translate' });
};
