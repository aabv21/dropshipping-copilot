import { render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { Fact, TestSaid } from '../../../supabase/functions/_shared/ask/facts.ts';
import { plain } from '../../test/screen.tsx';
import { Answer } from '../Answer.tsx';

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 23, 10) }); });
afterEach(() => { vi.useRealTimers(); });

const shown = (fact: Fact) => {
  const { container } = render(<MemoryRouter><Answer fact={fact} /></MemoryRouter>);
  return plain(container.textContent);
};
const month: Extract<Fact, { key: 'month' }> = { key: 'month', month: '2026-12', kept: 315_000, cameIn: 1_248_000, wentOut: 933_000, most: 'product', mostAmount: 412_000, delivered: 14, expenses: 23, uncosted: 0 };
const vacuum: TestSaid = { id: 't-1', about: 'p-vacuum', product: 'Aspiradora', health: 'good', spent: 126_000, limit: 210_000, left: 84_000, most: 46_021, unwritten: 0 };
const { spent, limit, left, most, unwritten } = vacuum;

test('the figure first, then where it went and where it comes from', () => {
  expect(shown(month)).toBe('$ 315.000Entraron $ 1.248.000 y salieron $ 933.000. Lo que más pesó: producto, $ 412.000.Sale de 14 entregas y 23 gastos de diciembre. Ver las cuentas');
  expect(screen.getByRole('link', { name: 'Ver las cuentas' })).toHaveAttribute('href', '/ledger');
});

test('a loss is called a loss, and one of something is one', () => {
  expect(shown({ ...month, kept: -40_000, delivered: 1, expenses: 1 })).toMatch(/^Perdiste\$ 40\.000Entraron.*Sale de 1 entrega y 1 gasto de diciembre/);
});

test('with costs that nobody wrote, it says so beside the figure', () => {
  expect(shown({ ...month, uncosted: 1 })).toContain('Aquí falta lo que te costó el producto de 1 pedido que llegó: el resultado real es menor.');
});

test('with no order finished it gives no result', () => {
  expect(shown({ ...month, kept: null, cameIn: 0, wentOut: 96_000, delivered: 0 })).toMatch(/^Todavía no se sabe\. Has puesto \$ 96\.000, y no ha terminado ningún pedido\./);
});

test('what to do comes in order, each thing with where to do it', () => {
  const text = shown({ key: 'todo', steps: [
    { do: 'stop', product: 'Aspiradora', id: 'p-1', why: 'limit', left: 0 }, { do: 'stop', product: 'Rallador', id: 'p-2', why: 'bad', left: 84_000 },
    { do: 'write_ads', product: 'Batidora', id: 'p-3' }, { do: 'confirm', orders: 2 }, { do: 'test', product: 'Lámpara', id: 'p-4' }, { do: 'check' },
  ] });
  expect(screen.getAllByRole('heading').map(({ textContent }) => textContent)).toEqual(['Apaga los anuncios de Aspiradora', 'Mira la prueba de Rallador', 'Anota lo que gastaste en Batidora', 'Confirma 2 pedidos', 'Te alcanza para otra prueba', 'Revisa un producto']);
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/radar/p-1', '/radar/p-2', '/radar/p-3', '/ledger/orders', '/radar/p-4', '/radar']);
  expect(text).toContain('Va mal. Si paras hoy, guardas $ 84.000.');
  expect(text).toContain('Llevan más de 5 días en camino. ¿Llegaron o volvieron?');
});

test('one order, and nothing at all', () => {
  expect(shown({ key: 'todo', steps: [{ do: 'stop_ad', product: 'Lámpara', id: 'p-4', ad: 1, angle: 'problem', spent: 54_000, orders: 1 }] })).toContain('Apaga «El problema» de LámparaGastó $ 54.000 y trajo 1 pedido.');
  expect(shown({ key: 'todo', steps: [{ do: 'stop', product: 'Lámpara', id: 'p-4', why: 'ads', left: 39_000 }] })).toContain('Ninguno de los anuncios que siguen prendidos se paga.');
  expect(shown({ key: 'todo', steps: [{ do: 'confirm', orders: 1 }] })).toContain('Confirma 1 pedidoLleva más de 5 días en camino. ¿Llegó o volvió?');
  expect(shown({ key: 'todo', steps: [] })).toBe('Por ahora, nada. Este mes no te alcanza para otra prueba.');
});

test('each test says how it goes and what is left of its limit', () => {
  expect(shown({ key: 'tests', tests: [vacuum, { ...vacuum, id: 't-2', about: 'p-2', product: 'Lámpara', health: 'waiting' }, { ...vacuum, id: 't-3', product: 'Rallador', health: 'limit', spent: 215_000, left: 0 }] }))
    .toBe('AspiradoraVa bien$ 126.000 de $ 210.000.LámparaEsperando entregas$ 126.000 de $ 210.000.RalladorLlegaste a tu límite$ 215.000 de $ 210.000.');
  // The product may have a newer one.
  expect(screen.getByRole('link', { name: 'Lámpara' })).toHaveAttribute('href', '/radar/p-2?test=t-2');
});

test.each<[string, Fact, string]>([
  ['the budget', { key: 'budget', tests: 2, free: 480_000 }, '2 pruebasTe quedan $ 480.000 este mes para probar productos.Sale de tu presupuesto, menos lo que ya gastaste y lo que apartaste para tus pruebas. Ver tu presupuesto'],
  ['no money for another', { key: 'budget', tests: 0, free: -5_000 }, 'Este mes no alcanza para otra prueba completa.Te quedan $ 0 este mes para probar productos.Sale de tu presupuesto, menos lo que ya gastaste y lo que apartaste para tus pruebas. Ver tu presupuesto'],
  ['the best product', { key: 'best', id: 'p-1', product: 'Cepillo', kept: 313_000, delivered: 20, from: '2026-10-01' }, 'CepilloTe quedaron $ 313.000 con 20 entregas.Sale de tus pedidos y gastos desde el 1 de octubre. Ver sus números'],
  ['the best one, losing', { key: 'best', id: 'p-1', product: 'Cepillo', kept: -8_000, delivered: 0, from: '2026-10-01' }, 'Ninguno te ha dejado ganancia. El que menos ha perdido es Cepillo: $ 8.000.Sale de tus pedidos y gastos desde el 1 de octubre. Ver sus números'],
  ['ads for each order', { key: 'ads_per_order', amount: 15_000, orders: 3, from: '2026-10-01' }, '$ 15.000En publicidad, por cada pedido que te hicieron.Sale de 3 pedidos desde el 1 de octubre. Ver tus números'],
  ['shipping', { key: 'shipping', amount: 9_000, orders: 1, from: '2026-10-01' }, '$ 9.000En envíos y devoluciones, por cada pedido que te hicieron.Sale de 1 pedido desde el 1 de octubre. Ver tus números'],
  ['when to stop', { key: 'when_stop', spent, limit, left, most, unwritten }, 'Al llegar a $ 210.000. Llevas $ 126.000.También si cada pedido te cuesta más de $ 46.021 en publicidad.'],
  ['when to stop, already there', { key: 'when_stop', spent: 215_000, limit, left: 0, most: null, unwritten: 1 }, 'Ya: llegaste a tu límite de $ 210.000.Falta 1 día por anotar.'],
  ['what is left of the limit', { key: 'limit_left', spent, limit, left, most, unwritten: 2 }, '$ 84.000Llevas $ 126.000 de $ 210.000.Faltan 2 días por anotar, así que puede ser menos.'],
  ['what would have to change', { key: 'change', works: false, maxCost: 20_500, cost: 38_000, minPrice: 126_900, price: 89_900 }, 'Cualquiera de estas dos cosas alcanza:Que te cueste, como máximo$ 20.500hoy $ 38.000O venderlo, como mínimo, a$ 126.900hoy $ 89.900Sale de las cuentas de este producto. Cambiarlas'],
  ['only the price would do', { key: 'change', works: false, maxCost: null, cost: 38_000, minPrice: 126_900, price: 49_900 }, 'A $ 49.900 no alcanza, por barato que lo consigas. Te sirve si lo vendes a $ 126.900.Sale de las cuentas de este producto. Cambiarlas'],
  ['only the cost is known to do', { key: 'change', works: false, maxCost: 20_500, cost: null, minPrice: null, price: 89_900 }, 'Te sirve si lo consigues hasta en $ 20.500.Sale de las cuentas de este producto. Cambiarlas'],
  ['nothing would do', { key: 'change', works: false, maxCost: null, cost: 38_000, minPrice: null, price: 49_900 }, 'No alcanza ni con otro costo ni con otro precio. Mira cuánto cuesta enviarlo y cuántos llegan.Sale de las cuentas de este producto. Cambiarlas'],
  ['nothing has to change', { key: 'change', works: true, maxCost: 45_000, cost: 38_000, minPrice: 80_000, price: 89_900 }, 'Nada: con las cuentas de hoy ya te sirve.Sale de las cuentas de este producto. Cambiarlas'],
  ['the most for an order', { key: 'most_per_order', amount: 9_361 }, '$ 9.361En publicidad, para que te quede el 15% de cada venta. Sale de las cuentas de este producto.'],
  ['nothing for an order', { key: 'most_per_order', amount: 0 }, 'Con las cuentas de hoy, a este producto no le sobra nada para pagar publicidad.'],
  ['what costs the most', { key: 'costs_most', part: 'product', amount: 38_000, price: 89_900, guessedAds: true }, 'ProductoSon $ 38.000 de cada venta de $ 89.900.La publicidad es un cálculo: todavía no la has pagado para este producto.'],
  ['another price', { key: 'what_if', price: 70_000, cost: 38_000, beforeAds: 5_147, adsNeeded: 17_500, guessedAds: true, works: false }, 'No te convieneCada pedido te dejaría $ 5.147 antes de publicidad, y conseguir uno cuesta unos $ 17.500.Perderías unos $ 12.353 con cada uno.La publicidad es un cálculo: todavía no la has pagado para este producto.'],
])('%s', (_name, fact, text) => {
  expect(shown(fact)).toBe(text);
});

test('what is not known yet says what is missing, and where to put it', () => {
  for (const about of ['month', 'tests', 'budget', 'best', 'ads_per_order', 'shipping', 'change', 'most_per_order', 'costs_most', 'why', 'test_now', 'when_stop', 'limit_left'] as const) {
    const { container, unmount } = render(<MemoryRouter><Answer fact={{ key: 'nothing', about }} /></MemoryRouter>);
    expect(container.textContent, about).not.toMatch(/\d/);
    expect(within(container).getAllByRole('link'), about).toHaveLength(1);
    unmount();
  }
});

test('the numbers of a product are written on its page, wherever it was asked from', () => {
  render(<MemoryRouter><Answer about="p-1" fact={{ key: 'nothing', about: 'costs_most' }} /></MemoryRouter>);
  expect(screen.getByRole('link', { name: 'Hacer las cuentas' })).toHaveAttribute('href', '/radar/p-1/check?open=numbers');
});

test('how the app is used is a list of places', () => {
  shown({ key: 'how' });
  expect(screen.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual(['/radar', '/camera', '/radar?list=tests', '/ledger?open=new', '/ledger/numbers', '/more']);
});
