import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { factOf, OF_PRODUCT, OF_TEST, QUESTION_KEYS } from '../../../supabase/functions/_shared/ask/facts.ts';
import { readBusiness } from '../../../supabase/functions/_shared/assistant/read.ts';
import { BRUSH, CABLES, december } from '../../test/december.ts';
import { adRow, campaignRow } from '../../test/lamp.ts';
import { arrive } from '../../test/screen.tsx';
import { checkRow, entryRow, lessonRow, orderRow, testRow } from '../../test/server.ts';
import { running, VACUUM } from '../../test/vacuum.ts';
import { useFacts } from '../useFacts.ts';

beforeEach(arrive);
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

test('the assistant works out the same figures as the screens, for every question', async () => {
  const server = running();
  const { entries, orders } = december();
  server.products.push(BRUSH, CABLES);
  // More rows than fit in a page, a test that already lost, a rule learned from it, and a product that was set aside.
  server.entries.push(...entries, ...Array.from({ length: 1_100 }, () => entryRow({ type: 'tool', day: '2026-11-05', amount_minor: 100 })), entryRow({ product_id: CABLES.id, day: '2026-11-02', amount_minor: 200_000 }));
  server.orders.push(...orders, orderRow({ product_id: CABLES.id, state: 'returned', placed_on: '2026-11-02', shipped_on: '2026-11-03', returned_on: '2026-11-09' }));
  server.checks.push(checkRow({ price: 89_900, cost: 24_000, fees: 3_600, shipping: 14_500, back: 9_000, arrives: 60 }), checkRow({ product_id: CABLES.id, niche: 'car', dismissed_on: '2026-12-01', dismissed_why: 'other' }));
  server.tests.push(testRow({ product_id: CABLES.id, started_on: '2026-11-01', stopped_on: '2026-11-08', loss_limit: 200_000, reason: 'product', price: 59_900 }));
  server.lessons = [lessonRow({ kind: 'rule', niche: 'car', points: -10, source: 'results' }), lessonRow({ kind: 'rule', niche: 'pets', points: 10, state: 'paused' })];
  // Its three ads: one to turn off, one that sells, and one that it is too soon to judge.
  server.campaigns = [campaignRow({ id: 'now', product_id: VACUUM.id, ads: [
    adRow({ number: 1, spent_minor: 95_000, contacts: 9, counted_on: '2026-12-23' }), adRow({ number: 2, angle: 'seen', spent_minor: 31_000, contacts: 14, counted_on: '2026-12-23' }),
    adRow({ number: 3, angle: 'trust', spent_minor: null }),
  ] })];
  server.orders = server.orders.map((order, index) => (order.product_id === VACUUM.id && index < 7 ? { ...order, campaign_id: 'now', ad_number: 2 } : order));
  Object.assign(server.profile, { monthly_test_budget: 600_000, max_loss_per_test: 150_000 });

  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { result } = renderHook(useFacts, { wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider> });
  const { known } = await readBusiness('2026-12-23', { fetch: (url, init) => fetch(url, init), url: 'http://127.0.0.1:1', headers: {}, signal: new AbortController().signal });
  await waitFor(() => { expect(result.current.answer('todo')).toBeDefined(); });

  const isOne = (key: string) => [...OF_PRODUCT, ...OF_TEST].some((one) => one === key);
  for (const key of QUESTION_KEYS) for (const about of isOne(key) ? [VACUUM.id, BRUSH.id, CABLES.id, 'p-nobody'] : [undefined]) {
    expect({ key, about, fact: factOf(key, known, about) }).toEqual({ key, about, fact: result.current.answer(key, about) });
  }
  // It isn't comparing nothing with nothing.
  expect(QUESTION_KEYS.filter((key) => factOf(key, known, VACUUM.id).key === 'nothing')).toEqual([]);
  expect(factOf('todo', known)).toMatchObject({ steps: expect.arrayContaining([expect.objectContaining({ do: 'stop_ad', ad: 1, orders: 0 })]) as unknown });
  expect(factOf('why', known, VACUUM.id)).toMatchObject({ score: expect.any(Number) as number });
});
