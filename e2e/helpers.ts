import AxeBuilder from '@axe-core/playwright';
import { expect, type Page } from '@playwright/test';

import { admin, codeFor, local, signedIn } from '../integration/stack.ts';
import { AUTH_STORAGE_KEY } from '../src/lib/storedSession.ts';
import { claudeSays, jevSays } from '../supabase/functions/_shared/assistant/__tests__/sample.ts';
import { handle } from '../supabase/functions/_shared/assistant/handle.ts';
import { handleDraft } from '../supabase/functions/_shared/campaign/draft.ts';
import { handlePhoto } from '../supabase/functions/_shared/photo/identify.ts';

/** For the tests that answer in place of a server: in Safari's engine, what goes by the service worker can't be answered here. */
export const NO_WORKER = { serviceWorkers: 'block' } as const;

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
  // Safari's engine never finishes the install of a service worker that another page load cuts short. With `NO_WORKER` there is none to wait for.
  await page.evaluate(async () => { if (navigator.serviceWorker.register.toString().includes('[native code]')) await navigator.serviceWorker.ready; });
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

export const dayAgo = (days: number) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date(Date.now() - days * 86_400_000));

/** A product with everything looked up and its numbers done. */
export async function checkedProduct(user_id: string, name: string, cost: number) {
  const product_id = crypto.randomUUID();
  await admin.from('products').insert({ id: product_id, user_id, name }).throwOnError();
  await admin.from('product_checks').insert({
    user_id, product_id, niche: 'car', origin: 'US', q_video: 'yes', q_home: 'yes', q_price: 'yes', q_big: 'no', q_parts: 'no', q_permit: 'no', q_brand: 'no',
    price: 119_900, cost, fees: 4_800, shipping: 14_600, back: 9_000, arrives: 88,
  }).throwOnError();
  const look = (row: object) => ({ user_id, product_id, day: dayAgo(0), trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...row });
  await admin.from('observations').insert([
    look({ source: 'trends_origin', country: 'US', trend: 'up' }), look({ source: 'trends_here', country: 'CO', trend: 'up' }), look({ source: 'amazon', country: 'US', rank: 'best' }),
    look({ source: 'tiktok', country: 'US', found: true }), look({ source: 'offers_here', country: 'CO', offers: 14, low: 79_900, high: 139_900 }), look({ source: 'ads_here', country: 'CO', ads: 9 }),
  ] as never).throwOnError();
  return product_id;
}

/**
 * Turns the assistant on for this page only: its switch is one for the whole database, and other tests share it. What is asked goes to the code
 * of the server, here, with the data of this person; the two providers and the count are made up.
 */
export async function withAssistant(page: Page, says: Response[], { status = {}, judge = {} }: { status?: object; judge?: Record<string, number> } = {}) {
  const now = { is_on: true, used: 3, most: 100, again_on: null, drafts_used: 0, drafts_most: 2, drafts_again_on: null, photos_used: 0, photos_most: 10, photos_again_on: null, ...status };
  await page.route('**/rest/v1/rpc/assistant_status', (route) => route.fulfill({ json: now, headers: { 'access-control-allow-origin': '*' } }));
  for (const [name, attend] of [['ask', handle], ['draft', handleDraft], ['photo', handlePhoto]] as const) {
    await page.route(`**/functions/v1/${name}`, async (route) => {
      const sent = route.request(), headers = await sent.allHeaders();
      const settings = new Map(Object.entries({ APP_ORIGIN: headers['origin'] ?? '', SUPABASE_URL: local.url, SUPABASE_ANON_KEY: local.anon, SUPABASE_SERVICE_ROLE_KEY: 'none', TYPESAFE_API_KEY: 'none', ANTHROPIC_API_KEY: 'none' }));
      const request = new Request(sent.url(), { method: sent.method(), headers: { origin: headers['origin'] ?? '', authorization: headers['authorization'] ?? '', 'content-type': 'application/json' }, body: sent.postData() });
      const answer = await attend(request, (setting) => settings.get(setting) ?? '', (url, init) => {
        if (url.includes('typesafe')) return Promise.resolve(jevSays(judge));
        if (url.includes('anthropic')) return Promise.resolve(says.shift() ?? claudeSays({ type: 'text', text: 'No sé.' }));
        if (/take_\w+$/.test(url)) return Promise.resolve(Response.json('ok'));
        if (/close_\w+$/.test(url)) return Promise.resolve(new Response(null, { status: 204 }));
        return fetch(url, init);
      });
      await route.fulfill({ status: answer.status, headers: Object.fromEntries(answer.headers), body: await answer.text() });
    });
  }
}
