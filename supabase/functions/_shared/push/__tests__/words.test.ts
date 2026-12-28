import { expect, test } from 'vitest';

import type { PushRow } from '../send.ts';
import { say } from '../words.ts';

const base = { endpoint: '', p256dh: '', auth: '', product_id: 'p1', test_id: 't1', day: '2026-12-14', guessed: false, name: 'Luz solar', spent: 176_000, loss_limit: 210_000 };
const row = (more: Partial<PushRow>): PushRow => ({ ...base, language: 'es', details: false, kind: 'limit', n: 80, ...more });
const plain = (text: string) => text.replace(/\s/g, ' ');

const KINDS: Partial<PushRow>[] = [{ n: 80 }, { n: 100 }, { n: 80, guessed: true }, { n: 100, guessed: true }, { kind: 'late', n: 14 }, { kind: 'done', n: null }, { kind: 'week', n: null }, { kind: 'shop', n: 14 }, { kind: 'shop', n: 0 },
  { kind: 'meta_account', n: null }, { kind: 'meta_key', n: null }, { kind: 'meta_ends', n: null }, { kind: 'meta_quiet', n: null }, { kind: 'meta_apart', n: 14 }, { kind: 'meta_ads', n: 14 }];

test('a locked phone shows no name and no amount unless the person asked for it', () => {
  for (const language of ['es', 'en']) {
    const said = KINDS.map((kind) => { const { title, body } = say(row({ ...kind, language })); return `${title} ${body}`; });
    expect(said.join(' ')).not.toMatch(/Luz|\$|COP|\d{2,}/);
    expect(new Set(said).size).toBe(KINDS.length);
  }
  expect(say(row({ n: 100 }))).toMatchObject({ title: 'Una prueba llegó a su límite', body: 'Ábrela y apaga los anuncios.' });
  expect(say(row({ n: 100, language: 'en' }))).toMatchObject({ title: 'A test reached its limit' });
});

test('with details, it says which and how much', () => {
  const said = say(row({ details: true }));
  expect(said.title).toBe('Luz solar: cerca de su límite');
  expect(plain(said.body)).toBe('$ 176.000 de $ 210.000. Decide si sigues o paras.');
  expect(say(row({ details: true, kind: 'late', n: 4 })).title).toBe('Confirma 4 pedidos');
  expect(say(row({ details: true, kind: 'late', n: 1, language: 'en' })).title).toBe('Confirm 1 order');
  expect(say(row({ details: true, kind: 'shop', n: 3 })).title).toBe('3 ventas de tu tienda no están en tus cuentas');
  expect(say(row({ details: true, kind: 'shop', n: 1, language: 'en' })).title).toBe('1 sale from your store isn’t in your accounts');
  expect(say(row({ details: true, kind: 'shop', n: 0 })).title).toBe('Revisa la conexión con tu tienda');
  expect(say(row({ details: true, kind: 'meta_ads', n: 3 })).title).toBe('3 anuncios no dicen de qué producto son');
  expect(say(row({ details: true, kind: 'meta_ads', n: 1, language: 'en' })).title).toBe('1 ad doesn’t say which product it is of');
  expect(say(row({ details: true, kind: 'meta_ends', day: '2026-12-29' })).title).toBe('Tu clave de Meta se acaba el 29 de diciembre');
  expect(say(row({ details: true, kind: 'done' })).title).toBe('Luz solar: ya puedes ver cómo salió');
});

test('each one opens where it is solved, and takes the place of the one before about the same', () => {
  expect(KINDS.slice(0, 1).concat(KINDS.slice(4)).map((kind) => say(row(kind)).url)).toEqual(['/radar/p1', '/ledger/orders', '/radar/p1?test=t1', '/ledger?week=2026-12-14', '/ledger/orders', '/more/shop', ...Array.from({ length: 6 }, () => '/more/meta')]);
  // Each one says something else to do.
  expect(new Set(KINDS.map((kind) => say(row(kind)).tag)).size).toBe(KINDS.length - 3);
  expect(say(row({ n: 80 })).tag).toBe(say(row({ n: 100 })).tag);
  expect(say(row({ kind: 'late' })).tag).not.toBe(say(row({ kind: 'shop' })).tag);
  expect(say(row({ kind: 'late' })).tag).not.toBe(say(row({ kind: 'week' })).tag);
});
