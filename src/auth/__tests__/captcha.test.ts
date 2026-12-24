import { afterEach, beforeEach, expect, test, vi } from 'vitest';

beforeEach(() => {
  vi.resetModules();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  document.head.replaceChildren();
});

const load = async () => (await import('../captcha.ts')).solveCaptcha;

test('with no key there is no check, and nothing is loaded from outside', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', '');
  expect(await (await load())(document.createElement('div'))).toBeUndefined();
  expect(document.querySelector('script')).toBeNull();
});

test('with a key the widget gives one token and is taken away', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'key');
  const remove = vi.fn();
  const place = document.createElement('div');
  const render = vi.fn((_place: HTMLElement, options: { callback: (token: string) => void }) => { queueMicrotask(() => { options.callback('token'); }); return 'id'; });
  const answer = (await load())(place);
  vi.stubGlobal('turnstile', { render, remove });
  document.querySelector('script')?.dispatchEvent(new Event('load'));
  expect(await answer).toBe('token');
  expect(render.mock.calls[0]?.[0]).toBe(place);
  expect(remove).toHaveBeenCalledWith('id');
});

test('if the script cannot load the check fails, and the next try loads it again', async () => {
  vi.stubEnv('VITE_TURNSTILE_SITE_KEY', 'key');
  const solve = await load();
  const first = solve(document.createElement('div'));
  document.querySelector('script')?.dispatchEvent(new Event('error'));
  await expect(first).rejects.toThrow();
  void solve(document.createElement('div')).catch(() => undefined);
  expect(document.querySelectorAll('script')).toHaveLength(1);
});
