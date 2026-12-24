import { expect, test } from 'vitest';

import { searchLinks, supplierLinks, translateLink, whatsappLink } from '../links.ts';

const roller = { name: 'Rodillo quitapelos', nameThere: 'Pet hair roller', origin: 'US' as const };

test('each link opens the search of its page, with the name already in it', () => {
  expect(searchLinks(roller)).toEqual({
    trends_origin: 'https://trends.google.com/trends/explore?date=today%2012-m&geo=US&q=Pet%20hair%20roller',
    trends_here: 'https://trends.google.com/trends/explore?date=today%2012-m&geo=CO&q=Rodillo%20quitapelos',
    amazon: 'https://www.amazon.com/s?k=Pet%20hair%20roller',
    tiktok: 'https://www.tiktok.com/search?q=Pet%20hair%20roller',
    offers_here: 'https://listado.mercadolibre.com.co/rodillo-quitapelos',
    ads_here: 'https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=CO&q=Rodillo%20quitapelos&search_type=keyword_unordered',
  });
});

test('the ones abroad follow the country, and use the same name where they speak Spanish', () => {
  const inMexico = searchLinks({ ...roller, nameThere: null, origin: 'MX' });
  expect(inMexico.amazon).toBe('https://www.amazon.com.mx/s?k=Rodillo%20quitapelos');
  expect(inMexico.trends_origin).toContain('geo=MX&q=Rodillo%20quitapelos');
  expect(searchLinks({ ...roller, origin: 'BR' }).amazon).toMatch(/^https:\/\/www\.amazon\.com\.br\//);
  expect(searchLinks({ ...roller, origin: 'ES' }).amazon).toMatch(/^https:\/\/www\.amazon\.es\//);
});

test('signs, accents and emoji stay inside the search', () => {
  const name = 'Lámpara 3D & luz #1 niño 🌙';
  const links = searchLinks({ name, nameThere: null, origin: 'MX' });
  expect(new URL(links.amazon).searchParams.get('k')).toBe(name);
  expect(new URL(links.ads_here).searchParams.get('q')).toBe(name);
  expect(new URL(links.trends_here).searchParams.get('geo')).toBe('CO');
  expect(links.offers_here).toBe('https://listado.mercadolibre.com.co/lampara-3d-luz-1-nino');
  expect(new URL(translateLink(name, 'BR')).searchParams.get('text')).toBe(name);
});

test('a comma does not turn one search into two', () => {
  const { trends_here, trends_origin } = searchLinks({ name: 'Lámpara, de luna', nameThere: 'Lamp, moon', origin: 'US' });
  expect(new URL(trends_here).searchParams.get('q')).toBe('Lámpara de luna');
  expect(new URL(trends_origin).searchParams.get('q')).toBe('Lamp moon');
});

test('suppliers abroad are searched for in their language, and here in ours', () => {
  expect(supplierLinks(roller)).toEqual({
    aliexpress: 'https://www.aliexpress.com/wholesale?SearchText=Pet%20hair%20roller',
    alibaba: 'https://www.alibaba.com/trade/search?SearchText=Pet%20hair%20roller',
    google: 'https://www.google.com/search?q=Rodillo%20quitapelos%20proveedor%20dropshipping%20Colombia',
  });
});

test('a message keeps its lines and its signs on the way to WhatsApp', () => {
  const text = 'Hola & gracias.\n\n1. ¿Precio? #1 + IVA';
  expect(new URL(whatsappLink(text)).searchParams.get('text')).toBe(text);
  // An iPhone shows a plus sign as it comes, not as a space.
  expect(whatsappLink(text)).not.toContain('+');
});
