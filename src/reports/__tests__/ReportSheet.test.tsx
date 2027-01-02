import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BRUSH, CABLES, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { entryRow, fakeServer, orderRow, reversal } from '../../test/server.ts';
import { readWorkbook } from '../../test/workbook.ts';

const files: { name: string; content: Blob }[] = [];

beforeEach(async () => {
  await arrive();
  files.length = 0;
  let last = new Blob();
  URL.createObjectURL = (blob) => { last = blob as Blob; return 'blob:file'; };
  URL.revokeObjectURL = () => undefined;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function click(this: HTMLAnchorElement) { files.push({ name: this.download, content: last }); });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function numbers() {
  const server = fakeServer(profile);
  server.products = [BRUSH, CABLES];
  Object.assign(server, december());
  return server;
}
const panel = async () => within(await screen.findByRole('dialog', { name: 'Descargar reporte' }));
async function download(form: Awaited<ReturnType<typeof panel>>) {
  await userEvent.click(form.getByRole('button', { name: 'Descargar' }));
  await waitFor(() => { expect(files).toHaveLength(1); });
  const [file] = files;
  if (file === undefined) throw new Error('nothing was downloaded');
  return { name: file.name, bytes: new Uint8Array(await file.content.arrayBuffer()) };
}
const csvRows = (bytes: Uint8Array) => new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes).split('\r\n').slice(1, -1).map((line) => line.split(';'));
const sum = (values: (string | number | null | undefined)[]) => values.reduce<number>((total, value) => total + Number(value ?? 0), 0);

test('the simple file has one row per entry, and adds up to what the screen says', async () => {
  numbers();
  open('/ledger/numbers');
  expect((await card('¿Gané?')).text()).toContain('$ 313.000');
  await userEvent.click(screen.getByRole('link', { name: 'Descargar reporte' }));
  const form = await panel();
  expect(form.getByLabelText('Desde')).toHaveValue('2026-12-01');
  expect(form.getByLabelText('Hasta')).toHaveValue('2026-12-31');
  expect(await form.findByText('25 movimientos y 33 pedidos.')).toBeVisible();
  const { name, bytes } = await download(form);
  expect(name).toBe('dropshipping-copilot-2026-12-01-2026-12-31.csv');
  // Without this mark, Excel reads the accents wrong.
  expect([...bytes.slice(0, 3)]).toEqual([0xEF, 0xBB, 0xBF]);
  const rows = csvRows(bytes);
  expect(rows).toHaveLength(25);
  expect(rows[0]).toEqual(['2026-12-07', '"Venta entregada"', '"Cepillo de vapor"', '89900', '', '', '']);
  expect(sum(rows.map((row) => row[3]))).toBe(313_000);
  expect(form.getByRole('status')).toHaveTextContent('Listo');
});

test('what was corrected appears once, as it is now, and what was cancelled doesn’t', async () => {
  const server = fakeServer(profile);
  const wrong = entryRow({ amount_minor: 900_000 });
  const gone = entryRow({ amount_minor: 50_000 });
  server.entries = [wrong, reversal(wrong), entryRow({ amount_minor: 43_409, currency: 'USD', rate: 3_472.7, main_minor: 1_507_464, replaces: wrong.id, note: '=2+3' }), gone, reversal(gone)];
  open('/ledger/numbers?open=report');
  const form = await panel();
  expect(await form.findByText('1 movimiento y 0 pedidos.')).toBeVisible();
  expect(csvRows((await download(form)).bytes)).toEqual([['2026-12-23', '"Publicidad"', '""', '-1507464', '434,09', '3472,7', '"\'=2+3"']]);
});

test('without premium, the full report is offered but can’t be chosen', async () => {
  numbers();
  open('/ledger/numbers?open=report');
  const option = (await panel()).getByRole('radio', { name: /^Reporte completo, en Excel/ });
  expect(option).toBeDisabled();
  expect(option.closest('label')).toHaveTextContent('Próximamente, con Premium');
});

test('the full report has the same figures as the screen, and says what each one means', async () => {
  const server = numbers();
  server.premium = true;
  server.time = [{ id: 't-1', product_id: null, day: '2026-12-10', minutes: 840 }];
  server.orders = server.orders.map((order) => (order.id === server.orders[0]?.id ? { ...order, campaign_id: 'c-1', ad_number: 2 } : order));
  const told = server.orders[0];
  open('/ledger/numbers?open=report');
  const form = await panel();
  await waitFor(() => { expect(form.getByRole('radio', { name: /^Reporte completo/ })).toBeEnabled(); });
  await userEvent.click(form.getByRole('radio', { name: /^Reporte completo/ }));
  await form.findByText('25 movimientos y 33 pedidos.');
  const { name, bytes } = await download(form);
  expect(name).toBe('dropshipping-copilot-2026-12-01-2026-12-31.xlsx');
  const file = readWorkbook(bytes);
  expect([...file.keys()]).toEqual(['Resumen', 'Movimientos', 'Pedidos', 'Productos']);
  const [summary = [], entries = [], orders = [], products = []] = [...file.values()].map((rows) => rows.slice(1));

  const figure = new Map(summary.map(([title, value]) => [title, value]));
  expect(Object.fromEntries(figure)).toMatchObject({
    'Entró': 1_798_000, 'Producto': -560_000, 'Envíos y devoluciones': -387_000, 'Comisiones': -72_000, 'Publicidad': -466_000, 'Otros gastos': 0, 'Te quedó': 313_000,
    'Pedidos': 33, 'Llegaron': 20, 'Volvieron': 7, 'Horas trabajadas': 14,
  });
  expect(figure.get('Margen neto')).toBeCloseTo(0.174, 3);
  expect(figure.get('Pedidos entregados')).toBeCloseTo(20 / 27, 5);
  expect(figure.get('Ganancia por hora')).toBeCloseTo(313_000 / 14, 5);
  expect(summary.slice(2).filter(([, , meaning]) => typeof meaning !== 'string')).toEqual([]);
  expect(entries).toHaveLength(25);
  expect(sum(entries.map((row) => row[3]))).toBe(313_000);
  expect(orders).toHaveLength(33);
  // The name it has in Meta, so both files can be put together.
  const ad = file.get('Pedidos')?.[0]?.indexOf('Anuncio') ?? -1;
  expect(orders.map((row) => row[ad]).filter((said) => said !== null && said !== undefined && said !== '')).toEqual([`${told?.product_id === BRUSH.id ? BRUSH.name : CABLES.name}, anuncio 2`]);
  expect(products.map(([product]) => product)).toEqual(['Cepillo de vapor', 'Organizador de cables']);
  expect(sum(products.map((row) => row[3]))).toBe(313_000);
});

test('a figure that can’t be known yet says so instead of a number', async () => {
  const server = fakeServer(profile);
  server.premium = true;
  server.entries = [entryRow({ amount_minor: 124_000 })];
  server.time = [{ id: 't-1', product_id: null, day: '2026-12-10', minutes: 60 }];
  open('/ledger/numbers?open=report');
  const form = await panel();
  await waitFor(() => { expect(form.getByRole('radio', { name: /^Reporte completo/ })).toBeEnabled(); });
  await userEvent.click(form.getByRole('radio', { name: /^Reporte completo/ }));
  await form.findByText('1 movimiento y 0 pedidos.');
  const summary = readWorkbook((await download(form)).bytes).get('Resumen') ?? [];
  const unknown = summary.filter(([, value]) => value === 'Aún no se puede calcular').map(([title]) => title);
  expect(unknown).toEqual(['Margen neto', 'Pedidos entregados', 'Publicidad por pedido', 'Máximo de publicidad por pedido', 'Lo que trae cada peso', 'Días en llegar', 'Venta promedio', 'Ganancia por hora']);
});

test('a file never comes from an old copy while the latest is being read', async () => {
  const server = numbers();
  open('/ledger/numbers');
  await userEvent.click(await screen.findByRole('link', { name: 'Descargar reporte' }));
  await (await panel()).findByText('25 movimientos y 33 pedidos.');
  await userEvent.click((await panel()).getByRole('button', { name: 'Cerrar' }));
  // Recorded on another device a while later.
  server.entries.push(entryRow({ amount_minor: 700_000 }));
  vi.setSystemTime(new Date(2026, 11, 23, 10, 10));
  // Long enough to look at the screen meanwhile, even on a busy computer.
  server.delay = 500;
  await userEvent.click(screen.getByRole('link', { name: 'Descargar reporte' }));
  const form = await panel();
  await userEvent.click(form.getByRole('button', { name: 'Descargar' }));
  expect(files).toHaveLength(0);
  expect(form.getByText('Buscando lo último…')).toBeVisible();
  expect(await form.findByText('26 movimientos y 33 pedidos.', undefined, { timeout: 4_000 })).toBeVisible();
  expect(csvRows((await download(form)).bytes)).toHaveLength(26);
});

test('other dates bring what there is between them, and wrong or empty ones give no file', async () => {
  const server = numbers();
  server.entries.push(entryRow({ day: '2026-10-05', amount_minor: 7_000 }));
  server.orders.push(orderRow({ placed_on: '2026-10-05', state: 'cancelled', cancelled_on: '2026-10-06' }));
  open('/ledger/numbers?month=2026-11&open=report');
  const form = await panel();
  expect(await form.findByText('No hay nada registrado en esas fechas.')).toBeVisible();
  expect(form.queryByRole('button', { name: 'Descargar' })).not.toBeInTheDocument();
  const set = async (label: string, day: string) => {
    await userEvent.clear(form.getByLabelText(label));
    await userEvent.type(form.getByLabelText(label), day);
  };
  await set('Desde', '2026-12-01');
  expect(form.getByRole('alert')).toHaveTextContent('Elige dos fechas, la primera antes que la última.');
  await set('Desde', '2026-10-01');
  expect(await form.findByText('1 movimiento y 1 pedido.')).toBeVisible();
  expect((await download(form)).name).toBe('dropshipping-copilot-2026-10-01-2026-11-30.csv');
});
