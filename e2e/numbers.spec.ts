import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

const daysAgo = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));

/** Two products over the last three weeks: one that sells, and one that only spends. */
async function sell(user_id: string) {
  const [brush, cables] = [crypto.randomUUID(), crypto.randomUUID()];
  await admin.from('products').insert([{ id: brush, user_id, name: 'Cepillo de vapor para ropa' }, { id: cables, user_id, name: 'Organizador de cables' }]).throwOnError();
  const order = (state: 'delivered' | 'returned' | 'shipped', placed: number, end: number) => ({
    id: crypto.randomUUID(), user_id, product_id: brush, units: 1, amount_minor: 89_900, state, placed_on: daysAgo(placed), shipped_on: daysAgo(placed),
    delivered_on: state === 'delivered' ? daysAgo(end) : null, returned_on: state === 'returned' ? daysAgo(end) : null,
  });
  const arrived = Array.from({ length: 16 }, (_, index) => order('delivered', index + 4, index));
  await admin.from('orders').insert([...arrived, ...Array.from({ length: 5 }, (_, index) => order('returned', index + 5, index)), order('shipped', 8, 0), order('shipped', 2, 0)]).throwOnError();
  const entry = (type: string, day: string, amount_minor: number, rest = {}) => ({ id: crypto.randomUUID(), user_id, type, day, amount_minor, currency: 'COP', main_minor: amount_minor, product_id: brush, ...rest });
  await admin.from('ledger_entries').insert([
    ...arrived.map(({ id, delivered_on }) => entry('sale', delivered_on ?? '', 89_900, { order_id: id })),
    entry('product_cost', daysAgo(9), 448_000), entry('shipping', daysAgo(9), 310_000), entry('payment_fee', daysAgo(5), 57_000),
    entry('ad_spend', daysAgo(12), 200_000), entry('ad_spend', daysAgo(1), 96_000, { product_id: cables }), entry('tool', daysAgo(3), 59_000, { product_id: null }),
  ]).throwOnError();
}

test('Home and Numbers tell the same story, down to the entries behind a bar', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  await sell(id);
  await page.reload();
  // Counted over the days chosen, so the test says the same on any day of the month.
  await page.goto(`/ledger/numbers?from=${daysAgo(20)}&to=${daysAgo(0)}`);
  const won = page.locator('section', { has: page.getByRole('heading', { name: '¿Gané?' }) });
  await expect(won).toContainText('268.400');
  await expect(page.getByText('Llegaron 16 de 21. Volvieron 5.')).toBeVisible();
  await expect(page.getByRole('listitem').filter({ hasText: 'Organizador de cables' })).toContainText('96.000');
  await checkScreen(page, 'numbers');

  const bar = page.getByRole('list', { name: 'Ganancia por semana' }).getByRole('link').last();
  const said = (await bar.getAttribute('data-tip'))?.replace(/\D/g, '');
  await bar.click();
  await expect(page).toHaveURL(/\/ledger\?week=/);
  const left = await page.getByRole('row', { name: /^Te quedó/ }).textContent();
  expect(left?.replace(/\D/g, '')).toBe(said);
  await checkScreen(page, 'a week of entries');

  await page.getByRole('link', { name: 'Inicio' }).click();
  await expect(page.getByRole('heading', { name: 'Confirma' })).toHaveCount(0);
  await expect(page.getByText('Confirma 1 pedido')).toBeVisible();
  await checkScreen(page, 'home with sales');
});

test('one campaign has its own figures, and its bars open only its entries', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Paz');
  await sell(user_id);
  const { data: brush } = await admin.from('products').select('id').eq('user_id', user_id).eq('name', 'Cepillo de vapor para ropa').single().throwOnError();
  // Six orders were placed from that day to this one, and the ads of before aren't its own.
  await admin.from('product_tests').insert({ id: crypto.randomUUID(), user_id, product_id: brush.id, loss_limit: 210_000, daily: 35_000, started_on: daysAgo(9), verdict: 'test', snapshot: {} }).throwOnError();
  await page.goto('/ledger/numbers');
  await page.getByLabel('Producto').selectOption('Cepillo de vapor para ropa');
  await page.getByLabel('Campaña').selectOption({ index: 1 });
  const won = page.locator('section', { has: page.getByRole('heading', { name: '¿Gané?' }) });
  await expect(won).toContainText('de esta campaña');
  await checkScreen(page, 'the numbers of a campaign');

  const bar = page.getByRole('list', { name: 'Ganancia por semana' }).getByRole('link').last();
  const said = (await bar.getAttribute('data-tip'))?.replace(/\D/g, '');
  await bar.click();
  await expect(page).toHaveURL(/campaign=/);
  await expect(page.getByText(/Cepillo de vapor para ropa\. Campaña del/)).toBeVisible();
  const left = await page.getByRole('row', { name: /^Te quedó/ }).textContent();
  expect(left?.replace(/\D/g, '')).toBe(said);
});

test('with little data, both say what is missing', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Leo');
  await admin.from('ledger_entries').insert([{ id: crypto.randomUUID(), user_id: id, type: 'ad_spend', day: daysAgo(0), amount_minor: 124_000, currency: 'COP', main_minor: 124_000 }]).throwOnError();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Has puesto' })).toBeVisible();
  await checkScreen(page, 'home, too soon');
  await page.goto('/ledger/numbers');
  await expect(page.getByRole('heading', { name: 'Qué falta para medir' })).toBeVisible();
  await checkScreen(page, 'numbers, too soon');
});

test('hundreds of millions fit on the smallest phone', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Sol');
  const entry = (type: string, amount_minor: number) => ({ id: crypto.randomUUID(), user_id: id, type, day: daysAgo(0), amount_minor, currency: 'COP', main_minor: amount_minor });
  await admin.from('ledger_entries').insert([entry('other_income', 988_888_888), entry('product_cost', 99_999_999)]).throwOnError();
  await page.reload();
  await expect(page.getByText('888.888.889').first()).toBeVisible();
  await expect(page.getByText(/Cada marca son .*100\.000\.000/)).toBeVisible();
  await checkScreen(page, 'home with hundreds of millions');
  await page.goto('/ledger/numbers');
  await expect(page.getByText('888.888.889').first()).toBeVisible();
  await checkScreen(page, 'numbers with hundreds of millions');
});

test('Home still says what was left with no connection', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Eva');
  await sell(id);
  await page.reload();
  const title = page.getByRole('heading', { name: /^En .* (te quedaron|perdiste)$/ });
  await expect(title).toBeVisible();
  await goOffline(page);
  await page.reload();
  await expect(title).toBeVisible();
  await expect(page.getByRole('status')).toContainText('Sin conexión');
});

test('the menu stays over whatever scrolls behind it', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Ana');
  await sell(id);
  const places = { '/': 'Ganancia por semana', '/ledger': 'Te quedó', [`/ledger/numbers?from=${daysAgo(20)}&to=${daysAgo(0)}`]: '¿Gané?' };
  for (const [path, last] of Object.entries(places)) {
    await page.goto(path);
    await page.getByText(last).first().waitFor();
    const covered = await page.evaluate(() => {
      const found = new Set<string>();
      for (let top = 0; top < document.documentElement.scrollHeight; top += 20) {
        window.scrollTo(0, top);
        for (const link of document.querySelectorAll('.nav a')) {
          const { x, y, width, height } = link.getBoundingClientRect();
          if (!link.contains(document.elementFromPoint(x + width / 2, y + height / 2))) found.add(link.textContent);
        }
      }
      return [...found];
    });
    expect(covered, path).toEqual([]);
  }
});

test('the orders of a day can be counted, even with the text doubled', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const brush = crypto.randomUUID();
  await admin.from('products').insert({ id: brush, user_id, name: 'Cepillo de vapor para ropa' }).throwOnError();
  await admin.from('orders').insert(Array.from({ length: 4 }, () => ({ id: crypto.randomUUID(), user_id, product_id: brush, units: 1, amount_minor: 89_900, state: 'placed', placed_on: daysAgo(0) }))).throwOnError();
  await page.setViewportSize({ width: 320, height: 700 });
  await page.reload();
  await page.locator('.month .dots i').last().waitFor();
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  const inside = await page.evaluate(() => [...document.querySelectorAll('.month .dots i')].map((dot) => {
    const [one, day] = [dot.getBoundingClientRect(), (dot.closest('li') as HTMLElement).getBoundingClientRect()];
    return one.left >= day.left && one.right <= day.right && one.bottom <= day.bottom;
  }));
  expect(inside).toEqual([true, true, true, true]);
});
