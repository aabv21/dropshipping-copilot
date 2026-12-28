import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { LAMP, lampRunning } from '../../test/lamp.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { entryRow } from '../../test/server.ts';
import { type Begun, sortAds, toAds } from '../ads.ts';
import { type Field, guessColumns } from '../columns.ts';
import type { Table } from '../table.ts';

const HEADERS = ['Nombre del anuncio', 'Día', 'Importe gastado (COP)', 'Conversaciones con mensajes iniciadas'];
const table = (headers: string[], ...rows: string[][]): Table => ({ headers, rows: rows.map((cells, index) => ({ at: index + 2, cells })) });
const COLUMNS = new Map<number, Field>([[0, 'ad'], [1, 'day'], [2, 'amount'], [3, 'contacts']]);
const read = (...rows: string[][]) => toAds(table(HEADERS, ...rows), COLUMNS, { order: 'dmy', today: '2026-12-23' });

describe('the columns', () => {
  const guess = (headers: string[]) => Object.fromEntries([...guessColumns('ads', headers)].map(([index, field]) => [headers[index] ?? '', field]));
  test('of a report of Meta, in Spanish and in English', () => {
    expect(guess([...HEADERS, 'Inicio del informe', 'Fin del informe', 'Resultados'])).toEqual({ [HEADERS[0] ?? '']: 'ad', Día: 'day', [HEADERS[2] ?? '']: 'amount', [HEADERS[3] ?? '']: 'contacts' });
    expect(guess(['Reporting starts', 'Reporting ends', 'Ad name', 'Day', 'Results', 'Amount spent (COP)', 'Link clicks'])).toEqual({ 'Ad name': 'ad', Day: 'day', 'Amount spent (COP)': 'amount', Results: 'contacts' });
  });
  test('the first day of the report is not the day of the spending', () => {
    expect(guess(['Nombre del anuncio', 'Importe gastado (COP)', 'Inicio del informe', 'Fin del informe'])).not.toHaveProperty('Inicio del informe');
  });
});

describe('what the rows say', () => {
  test('the totals of the report, which have no ad, are not one more row', () => {
    const { spending, problems } = read(['', '', '171.000', '27'], ['Lámpara de luna, anuncio 1', '2026-12-19', '12.000', '2'], ['Lámpara de luna, anuncio 1', '2026-12-20', '', '']);
    expect(spending).toEqual([
      { at: 3, ad: 'Lámpara de luna, anuncio 1', day: '2026-12-19', amount: 12_000, contacts: 2 },
      // A day with nothing spent is still a day that the file covers.
      { at: 4, ad: 'Lámpara de luna, anuncio 1', day: '2026-12-20', amount: 0, contacts: 0 },
    ]);
    expect(problems).toEqual([]);
  });
  test('what can’t be understood is said, row by row', () => {
    expect(read(['A', 'ayer', '1.000', '1'], ['A', '2026-12-24', '1.000', '1'], ['A', '2026-12-20', 'mil', '1']).problems).toEqual([{ at: 2, what: 'import.wrong.day' }, { at: 3, what: 'import.wrong.future' }, { at: 4, what: 'import.wrong.expense' }]);
  });
  test('without a column of people, nothing is said of them', () => {
    expect(toAds(table(HEADERS, ['A', '2026-12-20', '1.000', '7']), new Map<number, Field>([[0, 'ad'], [1, 'day'], [2, 'amount']]), { order: 'dmy', today: '2026-12-23' }).spending[0]?.contacts).toBeNull();
  });
});

describe('what is new in them', () => {
  const TEST: Begun = { id: 'c-lamp', product: 'p-lamp', name: 'Lámpara de luna', started_on: '2026-12-19', stopped_on: null, complete_to: null, ads: ([1, 2, 3] as const).map((number) => ({ number, spent_minor: null, contacts: null, counted_on: null })) };
  const ad = (n: number, day: string, amount: number, contacts: number | null = 1) => ({ at: 2, ad: `Lámpara de luna, anuncio ${String(n)}`, day: `2026-12-${day}`, amount, contacts });
  const sort = (rows: ReturnType<typeof ad>[], more: Partial<Parameters<typeof sortAds>[1]> = {}) => sortAds(rows, { begun: [TEST], entries: [], picks: new Map(), sure: new Set(), today: '2026-12-23', ...more });
  const spent = (day: string, amount: number, change: Parameters<typeof entryRow>[0] = {}) => entryRow({ product_id: 'p-lamp', day: `2026-12-${day}`, amount_minor: amount, ...change });

  test('the rows are added by day and by ad, whatever the capitals', () => {
    const { days, tests, unknown } = sort([ad(1, '19', 12_000, 2), { ...ad(2, '19', 23_000, 4), ad: '  LAMPARA DE LUNA - Anuncio 2 ' }, ad(1, '20', 9_000), ad(3, '20', 0, 0)]);
    expect(days).toEqual([{ product: 'p-lamp', day: '2026-12-19', amount: 35_000, state: 'fresh', nth: 0 }, { product: 'p-lamp', day: '2026-12-20', amount: 9_000, state: 'fresh', nth: 0 }]);
    expect(tests).toMatchObject([{ state: 'whole', until: '2026-12-20', ads: [{ number: 1, spent: 21_000, contacts: 3 }, { number: 2, spent: 23_000, contacts: 4 }, { number: 3, spent: 0, contacts: 0 }] }]);
    expect(unknown).toEqual([]);
  });

  test('a day with its spending written, or said to be complete, is not brought again, and neither is today', () => {
    const rows = [ad(1, '19', 35_000), ad(1, '20', 35_000), ad(1, '21', 35_000), ad(1, '23', 8_000)];
    expect(sort(rows, { entries: [spent('19', 20_000)] }).days.map(({ state }) => state)).toEqual(['had', 'fresh', 'fresh', 'today']);
    // What the numbers of Meta added in one go covers the days before it.
    expect(sort(rows, { begun: [{ ...TEST, complete_to: '2026-12-20' }] }).days.map(({ state }) => state)).toEqual(['had', 'had', 'fresh', 'today']);
    // One written without its product may be this one.
    expect(sort(rows, { entries: [spent('20', 35_000, { product_id: null }), spent('21', 9_000, { product_id: null })] }).days.map(({ state }) => state)).toEqual(['fresh', 'had', 'fresh', 'today']);
  });

  test('one that was cancelled is missing again, with another id', () => {
    const wrong = spent('19', 35_000);
    const { days } = sort([ad(1, '19', 35_000)], { entries: [wrong, { ...spent('19', 35_000), reverses: wrong.id }] });
    expect(days).toMatchObject([{ state: 'fresh', nth: 1 }]);
  });

  test('a file that starts after the test says nothing of the totals, unless nothing was spent before', () => {
    const rows = [ad(1, '20', 35_000)];
    expect(sort(rows).tests).toMatchObject([{ state: 'short', asks: true }]);
    expect(sort(rows, { sure: new Set(['c-lamp']) }).tests).toMatchObject([{ state: 'whole' }]);
    // The accounts already say that something was.
    expect(sort(rows, { entries: [spent('19', 35_000)], sure: new Set(['c-lamp']) }).tests).toMatchObject([{ state: 'short', asks: false }]);
    expect(sort(rows).days).toMatchObject([{ state: 'fresh' }]);
  });

  test('numbers of a later day are not changed for those of an older file', () => {
    const later = { ...TEST, ads: TEST.ads.map((one) => ({ ...one, spent_minor: 50_000, contacts: 3, counted_on: '2026-12-22' })) };
    expect(sort([ad(1, '19', 35_000), ad(1, '20', 9_000)], { begun: [later] }).tests).toMatchObject([{ state: 'older' }]);
    expect(sort([ad(1, '19', 35_000), ad(1, '22', 35_000)], { begun: [later] }).tests).toMatchObject([{ state: 'whole' }]);
  });

  test('the same file again changes nothing', () => {
    const rows = [ad(1, '19', 12_000, 2), ad(1, '20', 9_000)];
    const saved = { ...TEST, complete_to: '2026-12-20', ads: [{ number: 1 as const, spent_minor: 21_000, contacts: 3, counted_on: '2026-12-20' }] };
    const again = sort(rows, { begun: [saved], entries: [spent('19', 12_000), spent('20', 9_000)] });
    expect(again.days.every(({ state }) => state === 'had')).toBe(true);
    expect(again.tests).toMatchObject([{ state: 'same' }]);
  });

  test('a product tested twice: each row goes to the test of its day', () => {
    const before = { ...TEST, id: 'c-old', started_on: '2026-12-01', stopped_on: '2026-12-05' };
    const { tests, days } = sort([ad(1, '01', 1_000), ad(1, '06', 500), ad(1, '19', 2_000)], { begun: [before, TEST] });
    expect(tests.map(({ test: { id }, ads }) => [id, ads[0]?.spent])).toEqual([['c-lamp', 2_000], ['c-old', 1_000]]);
    // What was spent after its test ended was spent all the same.
    expect(days.map(({ amount }) => amount)).toEqual([1_000, 500, 2_000]);
  });

  test('an ad it doesn’t know is asked once, and counts only if the person says whose it is', () => {
    const rows = [{ ...ad(1, '19', 5_000), ad: 'video nuevo 2' }, { ...ad(1, '20', 6_000), ad: 'Video nuevo 2' }, { ...ad(1, '20', 1_000), ad: '🔥🔥' }, { ...ad(1, '20', 2_000), ad: '✨' }];
    const { unknown, days } = sort(rows);
    expect(unknown).toEqual([{ key: 'video nuevo 2', name: 'video nuevo 2', spent: 11_000, contacts: 2 }, { key: '🔥🔥', name: '🔥🔥', spent: 1_000, contacts: 1 }, { key: '✨', name: '✨', spent: 2_000, contacts: 1 }]);
    expect(days).toEqual([]);
    const picked = sort(rows, { picks: new Map([['video nuevo 2', 'p-other']]) });
    expect(picked.days).toMatchObject([{ product: 'p-other', day: '2026-12-19', amount: 5_000 }, { product: 'p-other', day: '2026-12-20', amount: 6_000 }]);
    expect(picked.tests).toEqual([]);
  });
});

describe('on the screen', () => {
  beforeEach(arrive);
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const none = { spent_minor: null, contacts: null, counted_on: null };
  const line = (n: number, day: string, amount: string, chats: string) => `"Lámpara de luna, anuncio ${String(n)}",2026-12-${day},${amount},${chats}`;
  const FILE = [line(1, '19', '14000', '3'), line(2, '19', '21000', '4'), line(1, '20', '35000', '5'), line(2, '21', '35000', '6'), line(3, '22', '31000', '4'), line(2, '23', '8000', '1'), 'video nuevo 2,2026-12-22,3000,0', ',,147000,23'];
  const csv = (lines = FILE, headers = HEADERS) => new File([[headers.map((header) => `"${header}"`).join(','), ...lines].join('\n')], 'anuncios.csv');
  const press = async (name: string | RegExp) => { await userEvent.click(await screen.findByRole('button', { name })); };
  const choose = async (file: File) => { await userEvent.upload(await screen.findByLabelText(/^Elegir (el archivo|otro)/), file); };
  /** Two days written, two missing, and nothing copied from Meta. */
  const missing = () => {
    const server = lampRunning({ ads: { 1: none, 2: none, 3: none } });
    server.entries = server.entries.slice(0, 2);
    server.products.push({ id: 'p-roll', name: 'Rodillo quitapelos' });
    return server;
  };

  test('it writes the days that are missing and the numbers of each ad, and again it brings nothing', async () => {
    const server = missing();
    open('/radar/p-lamp/results?open=count');
    await userEvent.click(await screen.findByRole('link', { name: 'Traer el archivo de Meta' }));
    expect(await screen.findByRole('radio', { name: 'Publicidad de Meta' })).toBeChecked();
    expect(screen.getByText('En Meta: nivel «Anuncios», desglose «Por día», y luego «Exportar».')).toBeVisible();
    await choose(csv());
    expect(await screen.findByText('Tiene 8 filas. ¿La app entendió bien cada columna?')).toBeVisible();
    await press('Seguir');

    const days = await card('Publicidad que falta anotar');
    expect(days.text()).toContain('$ 66.000De los $ 147.000 que tiene el archivo.');
    expect(within(days.getByRole('table')).getAllByRole('row').map((row) => plain([...row.children].map(({ textContent }) => textContent).join(': '))))
      .toEqual(['19 de diciembre: Ya lo anotaste', '20 de diciembre: Ya lo anotaste', '21 de diciembre: $ 35.000', '22 de diciembre: $ 31.000']);
    expect(days.text()).toContain('El día de hoy no se trae, porque aún no termina.');
    const ads = await card('Los anuncios del archivo');
    expect(ads.getAllByRole('listitem').map(({ textContent }) => plain(textContent))).toEqual([
      'Lámpara de luna, anuncio 1El problema$ 49.000, 8 conversaciones.', 'Lámpara de luna, anuncio 2Verlo en acción$ 64.000, 11 conversaciones.', 'Lámpara de luna, anuncio 3La confianza$ 31.000, 4 conversaciones.',
      expect.stringMatching(/^video nuevo 2No lo reconoce\$ 3.000/),
    ]);
    const whose = ads.getByRole('combobox', { name: '¿De qué producto es?: video nuevo 2' });
    expect(whose).toHaveDisplayValue('No traerlo');
    await userEvent.selectOptions(whose, 'Rodillo quitapelos');
    expect((await card('Publicidad que falta anotar')).text()).toContain('$ 69.000');
    await userEvent.selectOptions(whose, 'No traerlo');
    expect(server.calls.filter(({ path }) => /ads|entry/.test(path)).filter(({ method }) => method !== 'GET')).toEqual([]);

    await userEvent.dblClick(await screen.findByRole('button', { name: 'Anotar 2 días' }));
    expect(await screen.findByRole('heading', { name: 'Listo: se anotaron 2 días de publicidad' })).toHaveFocus();
    expect(server.entries.slice(2).map(({ type, day, amount_minor, product_id }) => [type, day, amount_minor, product_id])).toEqual([['ad_spend', '2026-12-21', 35_000, LAMP.id], ['ad_spend', '2026-12-22', 31_000, LAMP.id]]);
    // Of today, the numbers of each ad are as true as when they are copied by hand.
    expect(server.campaigns[0]?.ads).toMatchObject([{ spent_minor: 49_000, contacts: 8, counted_on: '2026-12-23' }, { spent_minor: 64_000, contacts: 11 }, { spent_minor: 31_000, contacts: 4 }]);
    expect(server.tests[0]?.ads_complete_to).toBe('2026-12-22');
    expect(screen.getByRole('link', { name: 'Ver los anuncios' })).toHaveAttribute('href', '/radar/p-lamp/results');

    await press('Traer otro archivo');
    await choose(csv());
    await press('Seguir');
    const again = await card('Nada nuevo');
    expect(again.text()).toContain('Lo que tiene el archivo ya lo tenías.');
    expect(again.queryByRole('button', { name: /^(Anotar|Actualizar)/ })).not.toBeInTheDocument();
  });

  test('a file of the last days brings them, and asks before saying how much each ad has', async () => {
    const server = missing();
    server.entries = [];
    open('/ledger/import?what=ads');
    await choose(csv(FILE.slice(2)));
    await press('Seguir');
    const ads = await card('Los anuncios del archivo');
    expect(ads.text()).toContain('El archivo empieza el 20 de diciembre y la prueba el 19 de diciembre, así que no dice cuánto lleva cada anuncio en total.');
    expect(ads.getByRole('radio', { name: 'Sí, o no sé' })).toBeChecked();
    await press('Anotar 3 días');
    await screen.findByRole('heading', { name: 'Listo: se anotaron 3 días de publicidad' });
    expect(server.campaigns[0]?.ads.map(({ spent_minor }) => spent_minor)).toEqual([null, null, null]);
    expect(server.tests[0]?.ads_complete_to).toBeNull();

    await press('Traer otro archivo');
    await choose(csv(FILE.slice(2)));
    await press('Seguir');
    await userEvent.click((await card('Los anuncios del archivo')).getByRole('radio', { name: 'No, nada' }));
    await press('Actualizar 3 anuncios');
    expect(await screen.findByRole('heading', { name: 'Listo: tus anuncios están al día' })).toHaveFocus();
    expect(server.campaigns[0]?.ads.map(({ spent_minor }) => spent_minor)).toEqual([35_000, 43_000, 31_000]);
    expect(server.entries).toHaveLength(3);
  });

  test('dollars are not read as pesos, and a file with no days says what to choose', async () => {
    missing();
    open('/ledger/import?what=ads');
    await choose(csv(FILE, ['Nombre del anuncio', 'Día', 'Importe gastado (USD)', 'Resultados']));
    await press('Seguir');
    expect(await screen.findByRole('alert')).toHaveTextContent('«Importe gastado (USD)» no está en pesos. Anota ese gasto a mano, en dólares, y la app lo pasa a pesos.');
    await choose(csv(['"Lámpara de luna, anuncio 1",147000,2026-12-19,2026-12-23'], ['Nombre del anuncio', 'Importe gastado (COP)', 'Inicio del informe', 'Fin del informe']));
    await screen.findByText('Tiene 1 fila. ¿La app entendió bien cada columna?');
    await press('Seguir');
    expect(await screen.findByRole('alert')).toHaveTextContent('El archivo no dice cuánto se gastó cada día. En Meta, elige el desglose «Por día» y expórtalo otra vez.');
  });

  test('a connection that is lost halfway leaves nothing twice', async () => {
    const server = missing();
    open('/ledger/import?what=ads');
    await choose(csv());
    await press('Seguir');
    const send = fetch;
    vi.stubGlobal('fetch', vi.fn((...request: Parameters<typeof fetch>) => {
      server.loseAnswer = server.entries.length === 3 && (request[0] as string).includes('add_entry');
      return send(...request);
    }));
    await press('Anotar 2 días');
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    await press(/^(Anotar|Actualizar)/);
    await screen.findByRole('heading', { name: /^Listo/ });
    expect(server.entries.map(({ day }) => day).sort()).toEqual(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22']);
    expect(server.campaigns[0]?.ads[1]).toMatchObject({ spent_minor: 64_000 });
  });
});
