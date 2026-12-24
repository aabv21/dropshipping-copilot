import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { admin, codeFor, signedIn } from '../integration/stack.ts';
import { AUTH_STORAGE_KEY } from '../src/lib/storedSession.ts';

/** Signs in through the screens, with the code from the mailbox. */
export async function signIn(page: Page, email: string) {
  await page.getByLabel('Tu correo').fill(email);
  await page.getByRole('button', { name: 'Enviarme el código' }).click();
  await page.getByLabel('Código de 6 números').fill(await codeFor(email));
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Someone who already finished the first steps, signed in on this browser without going through the screens. */
export async function arriveSignedIn(page: Page, name: string) {
  const { person, email, id } = await signedIn();
  // What the headers of the host block may not show on the screen, only here.
  page.on('console', (message) => { expect.soft(message.text()).not.toContain('Content Security Policy'); });
  const { error } = await admin.from('profiles')
    .update({ display_name: name, monthly_test_budget: 690_000, max_loss_per_test: 210_000, experience: 'starting', onboarding_completed_at: new Date().toISOString() })
    .eq('user_id', id);
  if (error !== null) throw error;
  const { data } = await person.auth.getSession();
  await page.goto('/');
  await page.evaluate(([key, session]) => { localStorage.setItem(key, session); }, [AUTH_STORAGE_KEY, JSON.stringify(data.session)] as const);
  await page.goto('/');
  await page.getByRole('navigation').waitFor();
  return { email, id };
}

/** Cuts the connection once the device has what it needs to do without it: the app's files, and the data, written a moment after it is read. */
export async function goOffline(page: Page) {
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1_500);
  await page.context().setOffline(true);
}

/** How many pixels stick out at the side, of the page or of the panel over it. */
const overflow = () => {
  const panel = document.querySelector('dialog');
  return Math.max(document.documentElement.scrollWidth - window.innerWidth, panel === null ? 0 : panel.scrollWidth - panel.clientWidth);
};

/** What every screen has to meet: accessible in light and dark, and nothing cut off on a small phone, even with the text doubled. */
export async function checkScreen(page: Page, screen: string) {
  for (const colorScheme of ['dark', 'light'] as const) {
    await page.emulateMedia({ colorScheme });
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter(({ impact }) => impact === 'serious' || impact === 'critical');
    expect.soft(serious.map(({ id, nodes }) => `${id}: ${nodes.map(({ html }) => html).join(' ')}`), `${screen}, ${colorScheme}`).toEqual([]);
  }
  const size = page.viewportSize();
  if (size === null) return;
  await page.setViewportSize({ width: 320, height: size.height });
  expect.soft(await page.evaluate(overflow), `${screen}, 320 px`).toBeLessThanOrEqual(0);
  await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
  expect.soft(await page.evaluate(overflow), `${screen}, 320 px with the text doubled`).toBeLessThanOrEqual(0);
  await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
  await page.setViewportSize(size);
}
