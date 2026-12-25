import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { AdRow } from '../useCampaign.ts';
import { adRow, campaignRow, withLamp } from '../../test/lamp.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { checkRow, entryRow, orderRow, testRow } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ANGLES = ['problem', 'seen', 'trust'] as const;
const COSTS = { price: 99_900, cost: 24_000, fees: 4_000, shipping: 14_500, back: 9_000, arrives: 75 };

/** Finished tests of the category of the lamp. `sold` are the four orders of each one, by their ad. */
function finished(tests: readonly { id: string; name: string; sold: readonly AdRow['number'][]; niche?: string; reason?: string }[], used = [1, 2, 3]) {
  const server = withLamp();
  server.campaigns = [campaignRow({ loss_limit: 210_000, daily: 35_000 })];
  for (const { id, name, sold, niche = 'home', reason = null } of tests) {
    server.products.push({ id, name });
    server.checks.push(checkRow({ product_id: id, niche, ...COSTS }));
    server.tests.push(testRow({ id: `t-${id}`, product_id: id, started_on: '2026-11-02', stopped_on: '2026-11-08', loss_limit: 210_000, price: 99_900, reason }));
    server.campaigns.push(campaignRow({ id: `t-${id}`, product_id: id, loss_limit: 210_000, daily: 35_000, ads: ANGLES.map((angle, index) => adRow({ number: (index + 1) as AdRow['number'], angle, used: used.includes(index + 1), spent_minor: 40_000, contacts: 5, counted_on: '2026-11-08' })) }));
    server.entries.push(entryRow({ product_id: id, amount_minor: 120_000, day: '2026-11-03' }));
    server.orders.push(...sold.map((ad, index) => orderRow({ id: `o-${id}-${String(index)}`, product_id: id, amount_minor: 99_900, placed_on: '2026-11-04', state: 'returned', shipped_on: '2026-11-05', returned_on: '2026-11-09', campaign_id: `t-${id}`, ad_number: ad })));
  }
  return server;
}
const TREE = { id: 'p-tree', name: 'Árbol de luz', sold: [2, 2, 2, 1] } as const;
const RUG = { id: 'p-rug', name: 'Tapete de memoria', sold: [2, 2, 2, 3] } as const;
const VASE = { id: 'p-vase', name: 'Florero flotante', sold: [3, 3, 3, 1] } as const;
const names = async () => {
  await screen.findByRole('heading', { level: 2, name: 'La confianza' });
  return screen.getAllByRole('heading', { level: 2 }).map(({ textContent }) => textContent);
};

test('the next product of that category starts with the ad that worked best before, and says how it knows', async () => {
  const server = finished([TREE, RUG, VASE]);
  open('/radar/p-lamp/ads?step=2');
  const said = await card('Empieza por «Verlo en acción»');
  expect(said.text()).toContain('En Hogar fue el que mejor funcionó en 2 de tus 3 pruebas. Grábalo primero.');
  expect(await names()).toEqual(['Empieza por «Verlo en acción»', 'Verlo en acción', 'El problema', 'La confianza']);
  await userEvent.click(said.getByText('Ver esas pruebas'));
  expect(said.getAllByRole('link').map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
    ['Árbol de luz', '/radar/p-tree/results?test=t-p-tree'], ['Tapete de memoria', '/radar/p-rug/results?test=t-p-rug'],
  ]);
  // Its number is the one that the guide and the messages use, so it doesn't change.
  await userEvent.click(screen.getByRole('link', { name: /: Verlo en acción$/ }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Verlo en acción' })).toBeVisible();
  expect(server.campaigns[0]?.ads.every(({ angle, number }) => ANGLES[number - 1] === angle)).toBe(true);
});

test.each([
  ['only one test says so', [TREE, VASE], [1, 2, 3]],
  ['it was in another category', [TREE, { ...RUG, niche: 'kitchen' }], [1, 2, 3]],
  ['there was only one ad, so nothing to compare it with', [TREE, RUG], [2]],
])('nothing is said if %s', async (_why, tests, used) => {
  finished(tests, used);
  open('/radar/p-lamp/ads?step=2');
  expect(await names()).toEqual(['El problema', 'Verlo en acción', 'La confianza']);
});

test('an order that turns out to be of another ad changes it', async () => {
  const server = finished([TREE, RUG]);
  server.orders = server.orders.map((order) => (order.product_id === 'p-rug' && order.ad_number === 2 ? { ...order, ad_number: 3 } : order));
  open('/radar/p-lamp/ads?step=2');
  expect(await names()).toEqual(['El problema', 'Verlo en acción', 'La confianza']);
});

test('when a test is lost because of the ad, what it offers to learn says which one sold least', async () => {
  finished([{ ...TREE, sold: [2, 2, 1] }]);
  open('/radar/p-tree?test=t-p-tree');
  await userEvent.click(await screen.findByRole('radio', { name: 'El anuncio' }));
  await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('El que menos vendió fue «La confianza». Empieza por otro, y graba el producto en uso.')).toBeVisible();
});
