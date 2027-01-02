import { describe, expect, test } from 'vitest';

import { guideFrom, otherPrice, promotionsFrom } from '../guide.ts';
import { type Ad, adsFrom, type Answers } from '../write.ts';

const ANSWERS: Answers = {
  problem: 'A los niños les cuesta dormir con la luz apagada.', does: 'Da una luz suave para la noche.', seen: 'Con un toque pasa de blanco a naranja.', brings: 'Trae la lámpara y el cable.',
  channel: 'whatsapp', onDelivery: true, arrives: '3-5',
};
const PRODUCT = { name: 'Lámpara de luna', price: 99_900 };
const guide = ({ answers = {}, ...input }: Partial<Omit<Parameters<typeof guideFrom>[0], 'answers'>> & { answers?: Partial<Answers> } = {}) => {
  const all = { ...ANSWERS, ...answers };
  return guideFrom({ product: PRODUCT, answers: all, ads: adsFrom(all, PRODUCT), limit: 210_000, daily: 35_000, tests: 0, starts: '2026-12-26', ...input });
};

describe('what to write in Meta', () => {
  test('the total is the limit, and it ends when the limit does, counting the first day', () => {
    expect(guide()).toMatchObject({ goal: 'chats', campaign: 'Lámpara de luna, prueba 1', total: 210_000, starts: '2026-12-26', ends: '2026-12-31' });
    expect(guide({ tests: 2 }).campaign).toBe('Lámpara de luna, prueba 3');
  });

  test.each([[210_000, 200_000, '2026-12-26'], [210_000, 300_000, '2026-12-26'], [100_000, 35_000, '2026-12-27']])('with %i in total and %i a day it ends on %s', (limit, daily, ends) => {
    expect(guide({ limit, daily }).ends).toBe(ends);
  });

  test('each ad has its number in its name and in the first message, so an order can say where it came from', () => {
    expect(guide().ads.map(({ name, first }) => [name, first])).toEqual([
      ['Lámpara de luna, anuncio 1', 'Hola, me interesa: Lámpara de luna (anuncio 1)'],
      ['Lámpara de luna, anuncio 2', 'Hola, me interesa: Lámpara de luna (anuncio 2)'],
      ['Lámpara de luna, anuncio 3', 'Hola, me interesa: Lámpara de luna (anuncio 3)'],
    ]);
  });

  test('its text and its title are the ones of the ad, whole', () => {
    const ad: Ad = { number: 2, angle: 'seen', text: '  Mira 😀\n\nDe blanco a naranja ', title: 'LUNA' };
    expect(guide({ ads: [ad] }).ads).toMatchObject([{ number: 2, text: ad.text, title: 'LUNA' }]);
  });

  test('the first answer says the price, how it is paid and what is needed to send it', () => {
    expect(guide().reply).toBe('¡Hola! Cuesta $ 99.900. Pagas cuando te llega, en 3 a 5 días. Para enviártelo necesito tu nombre, tu dirección y tu ciudad.');
    expect(guide({ answers: { onDelivery: false, arrives: '1-2' } }).reply).toContain('Cuesta $ 99.900. Te llega en 1 a 2 días.');
    expect(guide({ product: { ...PRODUCT, price: null } }).reply).toMatch(/^¡Hola! Pagas cuando te llega/);
  });

  test('with a shop nobody writes first: it goes for sales, and there is nothing to answer', () => {
    const shop = guide({ answers: { channel: 'shop' } });
    expect(shop).toMatchObject({ goal: 'sales', reply: null });
    expect(shop.ads.map(({ first }) => first)).toEqual([null, null, null]);
  });

  test('a name with spaces or lines of more is written in one line', () => {
    expect(guide({ product: { name: ' Lámpara \n de  luna ', price: null } })).toMatchObject({ campaign: 'Lámpara de luna, prueba 1', ads: [{ name: 'Lámpara de luna, anuncio 1' }, {}, {}] });
  });
});

describe('how much and how long in TikTok, where each video is paid for apart', () => {
  test.each([
    [210_000, 35_000, 3, { each: 70_000, days: 6, daily: 11_666 }], [100_000, 35_000, 3, { each: 33_333, days: 2, daily: 16_666 }], [210_000, 300_000, 1, { each: 210_000, days: 1, daily: 210_000 }],
  ])('%i in total and %i a day, with %i ads', (limit, daily, n, said) => {
    const promotions = promotionsFrom(guide({ limit, daily, ads: adsFrom(ANSWERS, PRODUCT).slice(0, n) }));
    expect(promotions).toEqual(said);
    // All of them together never go over the limit, whichever way TikTok asks for it.
    expect(promotions.each * n).toBeLessThanOrEqual(limit);
    expect(promotions.daily * promotions.days * n).toBeLessThanOrEqual(limit);
  });
});

describe('an ad that says a price the product no longer has', () => {
  test.each([
    ['Lámpara por $ 99.900', 109_900, 99_900], ['Solo $99.900.', 109_900, 99_900], ['Vale 99.900 pesos', 109_900, 99_900],
    // The one of today is there: the other one is of something else.
    ['Lámpara por $ 109.900, dos por $ 200.000', 109_900, null],
    ['Da luz 1.000 horas', 109_900, null], ['Sin precio', 109_900, null], ['Por $ 99.900', null, null],
  ])('%s, when it costs %s', (text, price, old) => {
    expect(otherPrice(text, price)).toBe(old);
  });
});
