import { expect, type Page, test } from '@playwright/test';

import { admin, local, removeInvited } from '../integration/stack.ts';
import { claudeSays, jevSays } from '../supabase/functions/_shared/assistant/__tests__/sample.ts';
import { handle } from '../supabase/functions/_shared/assistant/handle.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

test('from any screen the app answers with the person’s own figures, also with no connection', async ({ page, context }) => {
  // Other tests turn the assistant on, and its switch is one for the whole database.
  await page.route('**/rest/v1/rpc/assistant_status', (route) => route.fulfill({ json: { is_on: false, used: 0, most: 100, again_on: null }, headers: { 'access-control-allow-origin': '*' } }));
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const spent = { id: crypto.randomUUID(), user_id, type: 'ad_spend', day, currency: 'COP', amount_minor: 45_000, main_minor: 45_000 };
  const { error } = await admin.from('ledger_entries').insert(spent);
  if (error !== null) throw error;
  // Home is what reads the month.
  await page.goto('/');
  await expect(page.getByRole('main')).toContainText('45.000');
  await goOffline(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Cuentas' }).click();

  const button = page.getByRole('link', { name: 'Preguntar' });
  await button.click();
  const panel = page.getByRole('dialog', { name: 'Pregúntale a la app' });
  await panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }).click();
  await expect(panel.getByRole('log')).toContainText('Has puesto $ 45.000, y no ha terminado ningún pedido.');
  await expect(panel.getByRole('heading', { name: '¿Cuánto me quedó este mes?' })).toBeFocused();
  await checkScreen(page, 'an answer');
  await panel.getByLabel('Tu pregunta').fill('cuanto me cuesta traer un pedido');
  await panel.getByLabel('Tu pregunta').press('Enter');
  await expect(panel.getByRole('button', { name: '¿Cuánto gasto en envíos?' })).toBeVisible();
  await checkScreen(page, 'a question it does not know');

  // The way out is always in sight, however long the talk is, and the focus goes back to the button.
  await expect(panel.getByRole('button', { name: 'Cerrar' })).toBeInViewport();
  await page.keyboard.press('Escape');
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();
  await context.setOffline(false);

  // The back button of a phone closes it too.
  await button.click();
  await expect(panel).toBeVisible();
  await page.goBack();
  await expect(panel).toHaveCount(0);
  await expect(page).toHaveURL(/\/ledger$/);
});

test('the button never covers the last thing on a page, on the smallest phone', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await page.setViewportSize({ width: 320, height: 640 });
  for (const path of ['/', '/radar', '/ledger', '/ledger/numbers', '/more', '/more/plan', '/privacy']) {
    await page.goto(path);
    await page.getByRole('heading').first().waitFor();
    await expect(page.getByRole('link', { name: 'Preguntar' })).toBeInViewport();
    await page.waitForLoadState('networkidle');
    const gap = () => page.evaluate(() => {
      window.scrollTo(0, document.documentElement.scrollHeight);
      const main = document.querySelector('main') as HTMLElement;
      const end = Math.max(...[...main.children].map((child) => child.getBoundingClientRect().bottom));
      return (document.querySelector('.ask') as HTMLElement).getBoundingClientRect().top - end;
    });
    // More than once: the page grows when its data arrives.
    await expect.poll(gap, path).toBeGreaterThanOrEqual(0);
  }
});

test('the app may use its own microphone, and nobody else’s page may', async ({ request }) => {
  const { 'permissions-policy': policy } = (await request.get('/')).headers();
  expect(policy).toContain('microphone=(self)');
});

test('it can be told out loud, and what it hears can be corrected before asking', async ({ page }) => {
  // No browser of a test has anything to hear. The rest is the real one: the pointer, the panel and the styles.
  await page.addInitScript(() => {
    Object.assign(window, { SpeechRecognition: class {
      onstart?: () => void; onend?: () => void; onresult?: (event: unknown) => void;
      start() { this.onstart?.(); this.onresult?.({ results: [[{ transcript: 'cuánto me quedó este mes' }]] }); }
      stop() { this.onend?.(); }
      abort() { this.onend?.(); }
    } });
  });
  await arriveSignedIn(page, 'Ana');
  await page.getByRole('link', { name: 'Preguntar' }).click();
  const panel = page.getByRole('dialog', { name: 'Pregúntale a la app' });
  await panel.getByRole('button', { name: 'Hablar' }).click();
  await expect(panel).toContainText('Tu navegador convierte tu voz en texto.');
  await checkScreen(page, 'who turns the voice into text');
  await panel.getByRole('button', { name: 'Empezar a hablar' }).click();
  await expect(panel.getByRole('heading', { name: 'Te escucho' })).toBeVisible();
  await checkScreen(page, 'listening');
  await panel.getByRole('button', { name: 'Hablar' }).click();
  await expect(panel.getByLabel('Tu pregunta')).toHaveValue('cuánto me quedó este mes');
  await panel.getByRole('button', { name: 'Preguntar' }).click();
  await expect(panel.getByRole('log')).toContainText('Este mes no has anotado nada todavía.');
});

/**
 * Turns the assistant on for this page only: its switch is one for the whole database, and other tests share it. The messages go to the code of
 * the server, here, with the figures of this person; the two providers and the count of the messages are made up.
 */
async function withAssistant(page: Page, says: Response[], status: object = {}) {
  await page.route('**/rest/v1/rpc/assistant_status', (route) => route.fulfill({ json: { is_on: true, used: 3, most: 100, again_on: null, ...status }, headers: { 'access-control-allow-origin': '*' } }));
  await page.route('**/functions/v1/ask', async (route) => {
    const sent = route.request(), headers = await sent.allHeaders();
    const settings = new Map(Object.entries({ APP_ORIGIN: headers['origin'] ?? '', SUPABASE_URL: local.url, SUPABASE_ANON_KEY: local.anon, SUPABASE_SERVICE_ROLE_KEY: 'none', TYPESAFE_API_KEY: 'none', ANTHROPIC_API_KEY: 'none' }));
    const request = new Request(sent.url(), { method: sent.method(), headers: { origin: headers['origin'] ?? '', authorization: headers['authorization'] ?? '', 'content-type': 'application/json' }, body: sent.postData() });
    const answer = await handle(request, (name) => settings.get(name) ?? '', (url, init) => {
      if (url.includes('typesafe')) return Promise.resolve(jevSays());
      if (url.includes('anthropic')) return Promise.resolve(says.shift() ?? claudeSays({ type: 'text', text: 'No sé.' }));
      if (url.endsWith('take_message')) return Promise.resolve(Response.json('ok'));
      if (url.endsWith('close_message')) return Promise.resolve(new Response(null, { status: 204 }));
      return fetch(url, init);
    });
    await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: await answer.text() });
  });
}

test('talking with the assistant: an answer with the figures of the app, and an expense saved only when the person says so', async ({ page }) => {
  const { id: user_id } = await arriveSignedIn(page, 'Ana');
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const product_id = crypto.randomUUID();
  await admin.from('products').insert({ id: product_id, user_id, name: 'Aspiradora para carro' }).throwOnError();
  await admin.from('ledger_entries').insert({ id: crypto.randomUUID(), user_id, type: 'ad_spend', day, currency: 'COP', amount_minor: 45_000, main_minor: 45_000 }).throwOnError();
  const entries = async () => (await admin.from('ledger_entries').select('amount_minor').eq('user_id', user_id).order('created_at').throwOnError()).data.map(({ amount_minor }) => amount_minor);
  await withAssistant(page, [
    claudeSays({ type: 'use', name: 'look_up', input: { question: 'month', product: null } }),
    claudeSays({ type: 'text', text: 'Todavía no ha entrado nada: llevas 45.000 pesos puestos.' }),
    claudeSays({ type: 'use', name: 'propose_entry', input: { type: 'ad_spend', amount: 30_000, day, product: 'p1' } }),
    claudeSays({ type: 'text', text: '¿Lo guardo así?' }),
  ]);
  await page.goto('/');
  await page.getByRole('link', { name: 'Preguntar' }).click();
  const panel = page.getByRole('dialog', { name: 'Pregúntale a la app' });
  await expect(panel).toContainText('Lo que escribes lo lee un asistente de inteligencia artificial.');
  await checkScreen(page, 'before talking with the assistant');

  const ask = async (text: string) => { await panel.getByLabel('Tu pregunta').fill(text); await panel.getByLabel('Tu pregunta').press('Enter'); };
  await ask('explícame por qué siento que no gano nada');
  await expect(panel.getByRole('log')).toContainText('Todavía no ha entrado nada: llevas 45.000 pesos puestos.');
  await expect(panel.getByRole('log')).toContainText('Has puesto $ 45.000, y no ha terminado ningún pedido.');
  await checkScreen(page, 'an answer of the assistant');

  await ask('hoy gasté 30 mil en anuncios de la aspiradora');
  await expect(panel.getByRole('heading', { name: '¿Lo guardo así?' })).toBeVisible();
  await expect(panel.getByRole('row', { name: 'Producto Aspiradora para carro' })).toBeVisible();
  await checkScreen(page, 'an expense to confirm');
  expect(await entries()).toEqual([45_000]);
  await panel.getByRole('button', { name: 'Cambiar algo' }).click();
  await page.getByRole('dialog').getByLabel('Cuánto').fill('32.000');
  await checkScreen(page, 'changing an expense of the assistant');
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar movimiento' }).click();
  await expect(panel.getByText('Guardado en tus cuentas.')).toBeVisible();
  expect(await entries()).toEqual([45_000, 32_000]);
  await panel.getByRole('link', { name: 'Verlo' }).click();
  await expect(page.getByRole('dialog', { name: 'Publicidad' })).toContainText('32.000');
});

test('with no messages left it says until when, and the app still answers', async ({ page }) => {
  await arriveSignedIn(page, 'Ana');
  await withAssistant(page, [], { used: 100, again_on: '2099-01-01' });
  await page.goto('/');
  await page.getByRole('link', { name: 'Preguntar' }).click();
  const panel = page.getByRole('dialog', { name: 'Pregúntale a la app' });
  await expect(panel).toContainText('Ya usaste tus 100 mensajes');
  await checkScreen(page, 'no messages left');
  await panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }).click();
  await expect(panel.getByRole('log')).toContainText('Este mes no has anotado nada todavía.');
});
