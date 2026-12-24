import { expect, test } from 'vitest';

import { readWorkbook } from '../../test/workbook.ts';
import type { Cell, Sheet } from '../cells.ts';
import { toCsv } from '../csv.ts';
import { toXlsx } from '../xlsx.ts';

const sheet = (rows: Cell[][], name = 'Movimientos'): Sheet => ({ name, columns: (rows[0] ?? []).map((_, index) => ({ title: `Col ${String(index + 1)}`, width: 12 })), rows });
const lines = (rows: Cell[][], locale: 'es' | 'en' = 'es') => toCsv(sheet(rows), locale).split('\r\n').slice(1, -1);

test.each(['=1+1', '=HYPERLINK("http://example.com")', '+1', '-1', '@SUM(A1)', '\t=1+1', '\r=1+1', '\n=1+1', ' =1+1', '＝1+1', '＋1', '－1', '＠A1'])('a text like %j stays a text and can’t run anything', (text) => {
  expect(lines([[text]])[0]).toBe(`"'${text.replaceAll('"', '""')}"`);
  expect(readWorkbook(toXlsx([sheet([[text]])])).get('Movimientos')?.[1]).toEqual([text.replaceAll('\r', '\n')]);
});

test.each(['a,=1+1,b', 'a;=1+1;b', 'a\t=1+1', 'a\n=1+1', 'a, "=1+1"', 'a;""=1+1', '"=1+1', 'a,\t+1', 'a;-1', 'a,@SUM(A1)', 'a;＝1+1', 'a|=1+1'])('a program that splits %j where it shouldn’t finds nothing to run either', (text) => {
  for (const locale of ['es', 'en'] as const) {
    const pieces = (lines([[text]], locale)[0] ?? '').split(/[,;|\t\r\n]/).map((piece) => piece.replace(/^[\s"]+/, ''));
    expect(pieces.filter((piece) => /^[=+\-@＝＋－＠]/.test(piece)), locale).toEqual([]);
  }
});

test('a text keeps its quotes, separators and accents, and is never cut in two', () => {
  expect(lines([['Dijo "sí"; y pagó, ¿ya?', 'Talla 3-4']])).toEqual(['"Dijo ""sí""; y pagó, ¿ya?";"Talla 3-4"']);
});

test('numbers stay numbers and days stay days, as each language’s spreadsheets write them', () => {
  const row: Cell[] = [{ kind: 'pesos', value: -89_900 }, { kind: 'dollars', value: 12.5 }, { kind: 'day', value: '2026-12-07' }, null];
  expect(lines([row], 'es')).toEqual(['-89900;12,5;2026-12-07;']);
  expect(lines([row], 'en')).toEqual(['-89900,12.5,2026-12-07,']);
});

test('in Excel, a day is a day and not a text', () => {
  const days = ['1900-03-01', '2026-12-07', '2028-02-29'].map((value): Cell[] => [{ kind: 'day', value }]);
  expect(readWorkbook(toXlsx([sheet(days)])).get('Movimientos')?.slice(1)).toEqual([[61], [46_363], [46_812]]);
});

test('every sheet is there, with its titles and its values, and an empty cell stays empty', () => {
  const file = readWorkbook(toXlsx([sheet([['Cepillo & Cía. <1>', { kind: 'pesos', value: -313_000 }, null, { kind: 'percent', value: 0.174 }]], 'Uno'), sheet([], 'Dos & más')]));
  expect([...file]).toEqual([['Uno', [['Col 1', 'Col 2', 'Col 3', 'Col 4'], ['Cepillo & Cía. <1>', -313_000, null, 0.174]]], ['Dos & más', [[]]]]);
});

test('a text with characters that an Excel file can’t have doesn’t break it', () => {
  expect(readWorkbook(toXlsx([sheet([['a\u0001b\u000Bc\uFFFEd\uD800e 😀']])])).get('Movimientos')?.[1]).toEqual(['abcde 😀']);
});

test('ten thousand rows are written whole, and at once', () => {
  const rows = Array.from({ length: 10_000 }, (_, index): Cell[] => ['Cepillo de vapor', { kind: 'pesos', value: index }]);
  const started = performance.now();
  const file = toXlsx([sheet(rows)]);
  expect(performance.now() - started).toBeLessThan(2_000);
  expect(readWorkbook(file).get('Movimientos')).toHaveLength(10_001);
});
