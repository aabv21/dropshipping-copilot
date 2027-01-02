import { expect, test } from 'vitest';

import { compareLists, type IdeaList, namesIn } from '../ideas.ts';

test('each line is a name, without its place, its bullet or its quotes', () => {
  expect(namesIn('1. Lámpara de luna\n2) Rodillo quitapelos\n(3) Mini impresora\n#4 Corrector de postura\n5 - Termo digital\n• Aspiradora para carro\n- Masajeador\n"Organizador de cables"\n✅ Velas\n► Gafas\n7️⃣ Reloj\n1.º Cinta')).toEqual([
    'Lámpara de luna', 'Rodillo quitapelos', 'Mini impresora', 'Corrector de postura', 'Termo digital', 'Aspiradora para carro', 'Masajeador', 'Organizador de cables', 'Velas', 'Gafas', 'Reloj', 'Cinta',
  ]);
});

test('a number that is part of the name stays', () => {
  expect(namesIn('3 en 1 cargador\n1.5 litros termo\n4k proyector\n12 velas led\n360° Rotating organizer\n90º cable\n[2 Pack] Night light')).toEqual(['3 en 1 cargador', '1.5 litros termo', '4k proyector', '12 velas led', '360° Rotating organizer', '90º cable', '[2 Pack] Night light']);
});

test('numbers with no sign are places only when the lines count one after another', () => {
  expect(namesIn('Lo más buscado\n1 Termo\n2 Velas led\n3 3 en 1 cargador')).toEqual(['Lo más buscado', 'Termo', 'Velas led', '3 en 1 cargador']);
  expect(namesIn('1º Termo\n2º Velas\n3º Gafas')).toEqual(['Termo', 'Velas', 'Gafas']);
});

test('a comma is part of the name, in one line too', () => {
  expect(namesIn('Moon Lamp, 3D Printing LED 16 Colors, Gift for Kids')).toEqual(['Moon Lamp, 3D Printing LED 16 Colors, Gift for Kids']);
});

test('from a table, only the first column with words', () => {
  expect(namesIn('1\tPet hair roller\t200K+\t3 hours ago\nMoon lamp\t100K+')).toEqual(['Pet hair roller', 'Moon lamp']);
});

test('what is not a name goes away: blank lines, prices, percentages, places alone and links', () => {
  expect(namesIn('\n  \n1º\n$ 79.900\n+120%\n4.5\nhttps://www.amazon.com/dp/B0\nLámpara   de luna \n')).toEqual(['Lámpara de luna']);
});

test('a price with its currency is not a name, nor what the pages write of each one', () => {
  expect(namesIn('US$19.99\nCOP 79,900.00\n79.900 pesos\nUS$ 20 - US$ 30\nSales rank: 12 (was 11,095)\n4.6 out of 5 stars 12,345\n4,6 de 5 estrellas\n3 hours ago\nhace 5 horas\nPesos\nUSB cable')).toEqual(['Pesos', 'USB cable']);
});

test('what Amazon and Google Trends write around their lists is not a name', () => {
  expect(namesIn('Amazon Movers & Shakers\nOur biggest gainers in sales rank over the past 24 hours.\nAny Department\nMoon Lamp, Night Light\n3 offers from $9.49\nPrevious page\nNext page\nBack to top')).toEqual(['Moon Lamp, Night Light']);
  expect(namesIn('Trends\nExplore\nTrending now\nPast 24 hours\nAll categories\nSearch trends\nSearch volume\nStarted\nTrend breakdown\nheated blanket\n200K+\narrow_upward\n1,000%\n12 hours ago\ntrending_up\nActive\nLasted 9 hr\n+ 34 more\nquery_stats\nmoon lamp\nRows per page\n25\n1–25 of 312')).toEqual(['heated blanket', 'moon lamp']);
  // Words of those in a name are part of it.
  expect(namesIn('Active noise headphones\nBack to top bun maker\n34 more colors yarn')).toEqual(['Active noise headphones', 'Back to top bun maker', '34 more colors yarn']);
});

test('the same name is there once, and a label that the page repeats beside each one is not a name', () => {
  expect(namesIn(['Lámpara de luna', 'Termo', 'lampara de LUNA', 'Velas', 'Gafas'].map((name, at) => `${String(at + 1)}º\nMAYOR CRECIMIENTO\n${name}`).join('\n'))).toEqual(['Lámpara de luna', 'Termo', 'Velas', 'Gafas']);
});

test('a product that is in several lists of the page, or a list pasted again below itself, stays', () => {
  expect(namesIn('Las que más crecieron\nTermo\nVelas\nMás deseadas\nTermo\nMás populares\nGafas\nTermo')).toContain('Termo');
  expect(namesIn('Termo\nVelas\n'.repeat(3))).toEqual(['Termo', 'Velas']);
});

test('a name is never longer than that of a product', () => {
  const [name] = namesIn(`Lámpara ${'muy '.repeat(40)}larga\nTermo`);
  expect(name?.length).toBeLessThanOrEqual(120);
  expect(name).toMatch(/muy$/);
});

test('a name is never cut in the middle of an emoji, which the database refuses', () => {
  expect(namesIn(`${'a'.repeat(119)}😀 b`)).toEqual(['a'.repeat(119)]);
});

const list = (day: string, names: string[], page: IdeaList['page'] = 'mercadolibre'): IdeaList => ({ page, day, names });

test('with a list before, a name that was not in it is new, and the others say since when they are there', () => {
  const [compared] = compareLists([
    list('2026-12-09', ['Termo', 'Lámpara de luna']), list('2026-12-23', ['Rodillo', 'lampara de luna', 'Termo', 'Velas']), list('2026-12-16', ['LÁMPARA DE LUNA', 'Termo ', 'Otra cosa']), list('2026-12-02', ['Velas', 'Termo']),
  ]);
  expect(compared).toEqual({
    page: 'mercadolibre', day: '2026-12-23', before: '2026-12-16',
    ideas: [{ name: 'Rodillo', since: null }, { name: 'lampara de luna', since: '2026-12-09' }, { name: 'Termo', since: '2026-12-02' }, { name: 'Velas', since: null }],
  });
});

test('the first list of a page has nothing to compare with, and another page does not count', () => {
  expect(compareLists([list('2026-12-16', ['Termo']), list('2026-12-23', ['Moon lamp'], 'tiktok')])).toEqual([
    { page: 'tiktok', day: '2026-12-23', before: null, ideas: [{ name: 'Moon lamp', since: null }] },
    { page: 'mercadolibre', day: '2026-12-16', before: null, ideas: [{ name: 'Termo', since: null }] },
  ]);
});
