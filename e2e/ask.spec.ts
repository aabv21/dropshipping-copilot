import { expect, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { arriveSignedIn, checkScreen, goOffline } from './helpers.ts';

test.afterAll(removeInvited);

test('from any screen the app answers with the person’s own figures, also with no connection', async ({ page, context }) => {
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
