import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { latest } from '../../supabase/functions/_shared/decision/facts.ts';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import { dayOf } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { type Check, failed } from '../market/useChecks.ts';

type Tables = Database['public']['Tables'];
export type TestRow = Omit<Tables['product_tests']['Row'], 'user_id' | 'snapshot' | 'created_at' | 'updated_at'> & {
  /** What it was sold for when the test began, if the person had said. */
  price: number | null;
};
export type CorrectionRow = Omit<Tables['corrections']['Row'], 'user_id' | 'created_at'>;
type TestChange = Pick<Tables['product_tests']['Update'], 'loss_limit' | 'stopped_on' | 'ads_complete_to' | 'reason' | 'reason_note' | 'own_budget'>;
type NewTest = Pick<TestRow, 'id' | 'product_id' | 'loss_limit' | 'daily'>;
type NewCorrection = Pick<CorrectionRow, 'id' | 'product_id' | 'about' | 'note'>;

const TESTS = ['tests'];
const COLUMNS = 'id, product_id, loss_limit, daily, started_on, stopped_on, verdict, reason, reason_note, own_budget, ads_complete_to, price:snapshot->costs->price';

/** Every product the person has tested or is testing, the newest first. */
export const useTests = () => useQuery({
  queryKey: TESTS,
  queryFn: ({ signal }) => readAll<TestRow>((first, last) => supabase.from('product_tests').select(COLUMNS, { count: 'exact' }).order('started_on', { ascending: false }).order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** What the app was saying of a product, and what it was based on: it can't be worked out again later. */
function snapshotOf({ observations, answers, costs, permit }: Check, verdict: Verdict) {
  const { key, evidence, score } = verdict;
  const seen = Object.values(latest(observations, dayOf(new Date()))).map((look) => Object.fromEntries(Object.entries(look).filter(([name, value]) => name !== 'product_id' && value !== null)) as Record<string, string | number | boolean>);
  return { verdict: key, why: 'why' in verdict ? verdict.why : null, evidence, score: score.total, parts: { ...score.parts }, learned: score.learned, answers: { ...answers }, costs: { ...costs }, permit, seen };
}

/** All of them are harmless to repeat: the app chooses the identifiers. */
export function useWriteTest() {
  const client = useQueryClient();
  return useMemo(() => {
    const keep = async (change: (now: TestRow[]) => TestRow[]) => {
      // A read already under way would bring back the old values.
      await client.cancelQueries({ queryKey: TESTS });
      client.setQueryData<TestRow[]>(TESTS, (now) => now && change(now));
      void client.invalidateQueries({ queryKey: TESTS });
    };
    return {
      start: async (test: NewTest, check: Check, verdict: Verdict): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const started = { ...test, started_on: dayOf(new Date()), verdict: verdict.key };
        const { error, status } = await supabase.from('product_tests').upsert({ ...started, snapshot: snapshotOf(check, verdict) }, { onConflict: 'user_id,id', ignoreDuplicates: true });
        if (error?.code === '23505') {
          // One began on another device. The page changes to it as soon as it is read.
          await client.invalidateQueries({ queryKey: TESTS });
          return 'start.already';
        }
        if (error !== null) return failed(status);
        await keep((now) => [{ ...started, stopped_on: null, reason: null, reason_note: null, own_budget: null, ads_complete_to: null, price: check.costs.price }, ...now.filter(({ id }) => id !== test.id)]);
        return null;
      },
      change: async (id: string, change: TestChange): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { data, error, status } = await supabase.from('product_tests').update(change).eq('id', id).select(COLUMNS).single();
        if (error !== null) return failed(status);
        await keep((now) => now.map((test) => (test.id === id ? data as TestRow : test)));
        return null;
      },
      /** "This isn't right": kept with what the app was saying. */
      correct: async (correction: NewCorrection, check: Check, verdict: Verdict): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('corrections').upsert({ ...correction, snapshot: snapshotOf(check, verdict) }, { onConflict: 'user_id,id', ignoreDuplicates: true });
        return error === null ? null : failed(status);
      },
    };
  }, [client]);
}
