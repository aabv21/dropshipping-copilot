import { describe, expect, test } from 'vitest';

import { type Answers, adsFrom, folded, scenesFrom } from '../write.ts';

const LAMP = { name: 'Lámpara de luna', price: 99_900 };
const said: Answers = {
  problem: 'A los niños les cuesta dormir con la luz apagada.', does: 'Da una luz suave para la noche y se carga con cable.', seen: 'Con un toque pasa de blanco a naranja.',
  brings: 'Trae la lámpara, una base de madera y el cable para cargarla.', channel: 'whatsapp', onDelivery: true, arrives: '3-5',
};
const texts = (change: Partial<Answers>, product: { name: string; price: number | null } = LAMP) => adsFrom({ ...said, ...change }, product).map(({ text }) => text);

describe('three ads from the same answers', () => {
  test('each one starts somewhere else', () => {
    expect(adsFrom(said, LAMP)).toEqual([
      { number: 1, angle: 'problem', title: 'Lámpara de luna', text: 'A los niños les cuesta dormir con la luz apagada. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.' },
      { number: 2, angle: 'seen', title: 'Lámpara de luna por $ 99.900', text: 'Con un toque pasa de blanco a naranja. Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.' },
      { number: 3, angle: 'trust', title: 'Lámpara de luna por $ 99.900', text: 'Pagas cuando te llega, en 3 a 5 días. Trae la lámpara, una base de madera y el cable para cargarla.' },
    ]);
    expect(texts({}).map(({ length }) => length)).toEqual([125, 114, 99]);
  });

  test('without cash on delivery no ad mentions it', () => {
    expect(texts({ onDelivery: false }).join(' ')).not.toMatch(/pagas/i);
    expect(texts({ onDelivery: false })[2]).toBe('Te llega en 3 a 5 días. Trae la lámpara, una base de madera y el cable para cargarla.');
  });

  test('a list of what is in the box is said as a sentence', () => {
    const last = (brings: string) => texts({ brings })[2];
    expect(last('La lámpara, la base y el cable')).toBe('Pagas cuando te llega, en 3 a 5 días. Trae la lámpara, la base y el cable.');
    expect(last(' 2 lámparas')).toBe('Pagas cuando te llega, en 3 a 5 días. Trae 2 lámparas.');
    expect(last('Un cable USB')).toBe('Pagas cuando te llega, en 3 a 5 días. Trae un cable USB.');
    expect(last('Viene con su cable')).toBe('Pagas cuando te llega, en 3 a 5 días. Viene con su cable.');
    expect(last('La caja trae la lámpara y el cable')).toBe('Pagas cuando te llega, en 3 a 5 días. La caja trae la lámpara y el cable.');
    expect(last('')).toBe('Pagas cuando te llega, en 3 a 5 días.');
  });

  test('more than 10 days is said, not hidden', () => {
    expect(texts({ arrives: '10+' })[2]).toContain('Pagas cuando te llega, en más de 10 días.');
    expect(texts({ arrives: '10+', onDelivery: false })[2]).toContain('Te llega en más de 10 días.');
  });

  test('with no price the title is only the name, and a long name is cut at a word', () => {
    expect(adsFrom(said, { ...LAMP, price: null }).map(({ title }) => title)).toEqual(['Lámpara de luna', 'Lámpara de luna', 'Lámpara de luna']);
    const long = adsFrom(said, { name: 'Aspiradora portátil recargable para carro con filtro lavable y tres boquillas', price: 119_900 });
    expect(new Set(long.map(({ title }) => title))).toEqual(new Set(['Aspiradora portátil recargable para carro con filtro lavable']));
  });

  test('the price has a space that anyone can type, because it is pasted somewhere else', () => {
    expect(adsFrom(said, LAMP).map(({ text, title }) => text + title).join('')).not.toMatch(/[^\S ]/);
  });
});

describe('answers as people write them', () => {
  test.each([
    ['no final stop', 'da luz', 'Da luz.'],
    ['a final comma', 'Da luz, ', 'Da luz.'],
    ['its own ending', '¡Da luz!', '¡Da luz!'],
    ['a question', '¿No duerme?', '¿No duerme?'],
    ['an emoji at the end', 'Da luz 🌙', 'Da luz 🌙'],
    ['an emoji made of several', 'Para todos 👨‍👩‍👧', 'Para todos 👨‍👩‍👧'],
    ['a stop inside its quotes', 'Dice «hola.»', 'Dice «hola.»'],
    ['line breaks and double spaces', ' Da  luz\n\nsuave ', 'Da luz suave.'],
    ['capitals', 'DA LUZ SUAVE', 'DA LUZ SUAVE.'],
    ['a question with no capital', '¿no duerme?', '¿No duerme?'],
    ['a question that was not closed', '¿no duerme', '¿No duerme?'],
    ['nor its exclamation', '¡mira cómo cambia', '¡Mira cómo cambia!'],
    ['a question and something else', '¿No duerme? prueba esto', '¿No duerme? prueba esto.'],
    ['an emoji at the start', '🌙 da luz', '🌙 Da luz.'],
  ])('%s', (_name, typed, read) => {
    expect(texts({ problem: typed })[0]).toBe(`${read} Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.`);
  });

  test('an empty answer leaves its sentence out', () => {
    expect(texts({ problem: '  ', seen: '', brings: '' })).toEqual([
      'Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.', 'Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.', 'Pagas cuando te llega, en 3 a 5 días.',
    ]);
  });

  test.each(['.', '-', ' … ', '\u200b'])('nor does one with no words in it: %j', (typed) => {
    expect(texts({ problem: typed })[0]).toBe('Da una luz suave para la noche y se carga con cable. Pagas cuando te llega.');
  });

  test('the longest answers still fit in an ad', () => {
    const long = 'palabra '.repeat(15);
    expect(Math.max(...texts({ problem: long, does: long, seen: long, brings: long }).map(({ length }) => length))).toBeLessThan(600);
  });
});

test('the video has four scenes that last twenty seconds', () => {
  expect(scenesFrom(said)).toEqual([
    { seconds: 3, show: 'close', say: said.seen }, { seconds: 7, show: 'use', say: said.does }, { seconds: 6, show: 'place', say: said.problem }, { seconds: 4, show: 'box', say: 'Pagas cuando te llega.' },
  ]);
  expect(scenesFrom({ ...said, seen: '', onDelivery: false }).map(({ say }) => say)).toEqual(['', said.does, said.problem, 'Te llega en 3 a 5 días.']);
});

describe('what is read before "see more"', () => {
  test('a short text is read whole', () => {
    expect(folded(texts({})[0] ?? '')).toEqual({ seen: texts({})[0], more: false });
  });
  test('a long one is cut between two words', () => {
    const { seen, more } = folded(`${'luz '.repeat(30)}suavecita y larga`);
    expect(more).toBe(true);
    expect(seen).toBe('luz '.repeat(30).trim());
    expect(folded(`${'a'.repeat(120)}\nsegunda línea`).seen).toBe('a'.repeat(120));
  });
  test('a word that ends right there stays', () => {
    expect(folded(`${'a'.repeat(125)} más`).seen).toBe('a'.repeat(125));
  });
  test('and never inside an emoji', () => {
    const family = '👨‍👩‍👧';
    expect(folded(family.repeat(40)).seen).toBe(family.repeat(15));
  });
});
