import { afterEach, expect, test, vi } from 'vitest';

import { supabase } from '../supabase.ts';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** A connection that takes the request and never answers. */
const hang = () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => {
    signals.push(signal);
    return new Promise((_resolve, reject) => { signal.addEventListener('abort', () => { reject(new DOMException('Aborted', 'AbortError')); }); });
  });
  return signals;
};

test('every request gives up after 12 seconds, also a read that can be cancelled', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  hang();
  const answers = [supabase.from('products').select(), supabase.from('products').select().abortSignal(new AbortController().signal)].map(async (request) => (await request).status);
  await vi.advanceTimersByTimeAsync(12_000);
  expect(await Promise.all(answers)).toEqual([0, 0]);
});

test('a read that is cancelled stops at once', async () => {
  const signals = hang();
  const reader = new AbortController();
  const answer = supabase.from('products').select().abortSignal(reader.signal).then(({ status }) => status);
  await vi.waitFor(() => { expect(signals).toHaveLength(1); });
  reader.abort();
  expect(await answer).toBe(0);
  expect(signals[0]?.aborted).toBe(true);
});

test('the assistant has longer: it thinks for up to twenty seconds, and says so itself', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout'] });
  hang();
  const done = vi.fn();
  void supabase.functions.invoke('ask', { body: {} }).then(done);
  await vi.advanceTimersByTimeAsync(25_000);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(done).toHaveBeenCalledWith(expect.objectContaining({ data: null }));
});
