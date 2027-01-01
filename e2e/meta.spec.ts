import { expect, type Page, test } from '@playwright/test';

import { admin, local, removeInvited } from '../integration/stack.ts';
import { KEY, lampAd, type MadeUpMeta, madeUpMeta, simulatedMeta } from '../supabase/functions/_shared/meta/__tests__/simulated.ts';
import { handleMeta } from '../supabase/functions/_shared/meta/attend.ts';
import { arriveSignedIn, checkScreen, dayAgo, NO_WORKER } from './helpers.ts';

test.use(NO_WORKER);
test.afterAll(removeInvited);

const PROMO = { id: '120000000000002', name: 'Promo de diciembre', days: [{ day: dayAgo(3), spend: '7000', clicks: 40 }] };
const ACCOUNT = { id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', status: 1 };

/** A person with Premium who sells the moon lamp. */
async function withPremium(page: Page) {
  const { id } = await arriveSignedIn(page, 'Ana');
  const lamp = crypto.randomUUID();
  await admin.from('entitlements').upsert({ user_id: id, granted: true, granted_note: 'test' }).throwOnError();
  await admin.from('products').insert({ id: lamp, user_id: id, name: 'Lámpara de luna' }).throwOnError();
  return { id, lamp };
}
/** What the app asks our server is attended here, by its own code and with the data of this person. Meta is made up. */
async function withMeta(page: Page, meta: MadeUpMeta) {
  const talk = simulatedMeta(meta);
  await page.route('**/functions/v1/meta', async (route) => {
    const sent = route.request(), headers = await sent.allHeaders();
    const settings = new Map(Object.entries({ APP_ORIGIN: headers['origin'] ?? '', SUPABASE_URL: local.url, SUPABASE_ANON_KEY: local.anon, SUPABASE_SERVICE_ROLE_KEY: local.service }));
    const request = new Request(sent.url(), { method: sent.method(), headers: { origin: headers['origin'] ?? '', authorization: headers['authorization'] ?? '', 'content-type': 'application/json' }, body: sent.postData() });
    const answer = await handleMeta(request, (name) => settings.get(name) ?? '', (url, init) => (url.startsWith(local.url) ? fetch(url, init) : talk(url, init)));
    await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: await answer.text() });
  });
}
const cardOf = (page: Page, name: string) => page.locator('section', { has: page.getByRole('heading', { name }) });

test('the ads are connected, and what they spent enters the accounts once', async ({ page }) => {
  const { id, lamp } = await withPremium(page);
  const test = { id: crypto.randomUUID(), user_id: id, product_id: lamp };
  await admin.from('product_checks').insert({ product_id: lamp, user_id: id, niche: 'home', price: 89_900, cost: 24_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 80 }).throwOnError();
  await admin.from('campaigns').insert({ ...test, channel: 'whatsapp' }).throwOnError();
  await admin.from('ads').insert({ user_id: id, campaign_id: test.id, number: 1, angle: 'problem', text: 'Texto', title: 'Título', proposed: 'Texto' }).throwOnError();
  await admin.from('product_tests').insert({ ...test, loss_limit: 100_000, daily: 20_000, started_on: dayAgo(4), verdict: 'test', snapshot: {} }).throwOnError();
  // They had written part of a day by hand.
  await admin.from('ledger_entries').insert({ id: crypto.randomUUID(), user_id: id, type: 'ad_spend', day: dayAgo(2), amount_minor: 5_000, currency: 'COP', main_minor: 5_000, product_id: lamp }).throwOnError();
  const meta = madeUpMeta({ scopes: ['ads_read', 'ads_management'], accounts: [
    { ...ACCOUNT, ads: [lampAd([{ day: dayAgo(3), spend: '9000', chats: 4 }, { day: dayAgo(2), spend: '12000', chats: 6 }, { day: dayAgo(0), spend: '3000', chats: 1 }]), PROMO] },
    { ...ACCOUNT, id: '2222', name: 'La de México', currency: 'MXN', ads: [] },
  ] });
  await withMeta(page, meta);

  await page.goto('/more');
  await page.getByRole('link', { name: 'Traer lo que gasto' }).click();
  await expect(page.getByRole('heading', { name: 'Que el gasto llegue solo' })).toBeVisible();
  await checkScreen(page, 'Meta, with Premium');
  await page.getByRole('link', { name: 'Conectar mis anuncios' }).click();
  await expect(page.getByRole('heading', { name: 'Haz una clave en Meta' })).toBeVisible();
  await checkScreen(page, 'how to make the key');
  await page.getByRole('link', { name: 'Ya tengo la clave' }).click();
  await page.getByRole('textbox', { name: 'Clave' }).fill(KEY);
  await page.getByRole('button', { name: 'Revisar y guardar' }).click();
  // A key that could spend isn't kept.
  await expect(page.getByRole('alert')).toContainText('sirve para más que leer: ads_management');
  await checkScreen(page, 'a key that can do too much');
  meta.scopes = ['ads_read'];
  await page.getByRole('button', { name: 'Revisar y guardar' }).click();
  await expect(page.getByRole('radio', { name: /Mi tienda/ })).toBeChecked();
  await checkScreen(page, 'which account');
  await page.getByRole('button', { name: 'Usar esta cuenta' }).click();

  await expect(cardOf(page, 'Hoy, según Meta')).toContainText('3.000');
  await expect(page.getByRole('heading', { name: '1 anuncio no dice de qué producto es' })).toBeVisible();
  await expect(cardOf(page, 'Meta dice más de lo que anotaste')).toContainText('12.000');
  await checkScreen(page, 'Meta is connected, with things to say');
  await page.getByRole('link', { name: 'Decir de qué es: Promo de diciembre' }).click();
  await page.getByRole('radio', { name: 'De un producto' }).check();
  await page.getByRole('combobox', { name: 'Producto' }).selectOption('Lámpara de luna');
  await checkScreen(page, 'what an ad is of');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('heading', { name: /no dice de qué producto/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Dejar lo de Meta: Lámpara de luna' }).click();
  await expect(page.getByRole('heading', { name: 'Meta dice más de lo que anotaste' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Traer ahora' }).click();
  await expect(page.getByText('Se leyó hace poco', { exact: false })).toBeVisible();
  await checkScreen(page, 'Meta is connected');

  // 9.000 and 7.000 of one day, and 12.000 of the other in place of what was written. Today isn't over.
  const { data } = await admin.from('ledger_entries').select('day, main_minor').eq('user_id', id).throwOnError();
  const sums = new Map<string, number>();
  for (const { day, main_minor: main } of data) sums.set(day, (sums.get(day) ?? 0) + main);
  expect([...sums].sort()).toEqual([[dayAgo(3), 16_000], [dayAgo(2), 12_000]]);
  await page.goto(`/ledger?month=${dayAgo(2).slice(0, 7)}`);
  await expect(page.getByRole('main')).toContainText('12.000');
  // But today counts for the limit of the test already, and nobody has to write it.
  await page.goto(`/radar/${lamp}`);
  await expect(cardOf(page, '¿Cuánto llevas gastado?')).toContainText('31.000');
  await expect(cardOf(page, '¿Cuánto llevas gastado?')).toContainText('3.000 los dice Meta');
  await expect(page.getByText('Lo que gastas lo dice Meta.')).toBeVisible();
  await checkScreen(page, 'a test that Meta tells about');
  await page.goto(`/radar/${lamp}/results`);
  await expect(page.getByText('Lo dice Meta. Leído hoy', { exact: false })).toBeVisible();
  await checkScreen(page, 'ads that Meta tells about');

  // One of long ago that nobody said what it was is still asked about.
  await admin.from('meta_links').update({ since: dayAgo(200) }).eq('user_id', id).throwOnError();
  await admin.from('meta_ads').insert({ user_id: id, meta_ad: '99', name: 'Promo de hace meses' }).throwOnError();
  await admin.from('meta_days').insert({ user_id: id, meta_ad: '99', day: dayAgo(150), amount_minor: 6_000, currency: 'COP', main_minor: 6_000 }).throwOnError();
  await page.goto('/more/meta');
  await expect(cardOf(page, '1 anuncio no dice de qué producto es')).toContainText('6.000');
  await page.getByRole('link', { name: 'Desconectar' }).click();
  await expect(page.getByRole('dialog', { name: '¿Desconectar tus anuncios?' })).toBeVisible();
  await checkScreen(page, 'closing Meta');
  await page.getByRole('dialog').getByRole('button', { name: 'Desconectar' }).click();
  await expect(page.getByRole('link', { name: 'Conectar mis anuncios' })).toBeVisible();
});

test('a key that ends, and one that stopped, say what to do', async ({ page }) => {
  const { id } = await withPremium(page);
  // With no test open, the first reading begins with the month: on the 1st, what was spent days ago is left out.
  const promo = { ...PROMO, days: [{ day: dayAgo(0), spend: '7000', clicks: 40 }] };
  const meta = madeUpMeta({ expires: Math.round(Date.now() / 1_000) + 3 * 86_400, accounts: [{ ...ACCOUNT, status: 3, ads: [promo] }] });
  await withMeta(page, meta);
  await page.goto('/more/meta/connect/2');
  await page.getByRole('textbox', { name: 'Clave' }).fill(KEY);
  await page.getByRole('button', { name: 'Revisar y guardar' }).click();
  await page.getByRole('button', { name: 'Usar esta cuenta' }).click();
  await expect(page.getByRole('heading', { name: 'Meta detuvo tu cuenta publicitaria' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /^Tu clave se acaba el/ })).toBeVisible();
  await checkScreen(page, 'a stopped account and a key that ends');
  await page.goto('/notices');
  await expect(page.getByRole('list', { name: 'Avisos' }).getByRole('listitem')).toHaveCount(3);
  await expect(page.getByRole('link', { name: '1 anuncio no dice de qué producto es' })).toBeVisible();
  await checkScreen(page, 'what Meta left for the person');
  await page.goto('/more/meta');
  // Later, Meta no longer takes the key.
  await admin.from('meta_links').update({ read_at: new Date(Date.now() - 3_600_000).toISOString(), asked_at: null }).eq('user_id', id).throwOnError();
  meta.fails = { path: '/insights', status: 400, error: { code: 190 } };
  await page.getByRole('button', { name: 'Traer ahora' }).click();
  await expect(page.getByRole('heading', { name: 'La clave dejó de servir' })).toBeVisible();
  await checkScreen(page, 'the key stopped');
});

test('without Premium, the file is the way', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.goto('/more/meta');
  await expect(page.getByRole('heading', { name: 'Trae lo que gastaste con un archivo' })).toBeVisible();
  await checkScreen(page, 'Meta, without Premium');
  await page.getByRole('link', { name: 'Traer un archivo' }).click();
  await expect(page).toHaveURL(/what=ads/);
});
