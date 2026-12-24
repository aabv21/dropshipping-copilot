import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Lesson, Result } from '../../supabase/functions/_shared/lessons.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import { dayOf } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { failed } from '../market/useChecks.ts';
import { isSettled } from '../market/useOwnFigures.ts';
import { useTested } from '../trials/useTested.ts';

type Table = Database['public']['Tables']['lessons'];
export type LessonRow = Omit<Table['Row'], 'user_id' | 'updated_at'>;
type LessonChange = Pick<Table['Update'], 'kind' | 'price_from' | 'points' | 'text' | 'other_way' | 'source' | 'reason' | 'state'>;

const LESSONS = ['lessons'];
const COLUMNS = 'id, kind, niche, price_from, points, text, other_way, source, reason, state, created_at';

// The table only accepts the words of each list.
const toLessons = (rows: readonly LessonRow[]) => rows.map(({ created_at, ...row }) => ({ ...row, created_on: dayOf(new Date(created_at)) }) as Lesson);

/** Everything the app learned from the person, and what they said it shouldn't, the newest first. */
export const useLessons = () => useQuery({
  queryKey: LESSONS,
  queryFn: ({ signal }) => readAll<LessonRow>((first, last) => supabase.from('lessons').select(COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }).order('id').range(first, last).abortSignal(signal).throwOnError()),
  select: toLessons,
});

/** The lessons and the results that can go against them. Undefined while either is being read. What can't be read counts as none. */
export function useLearned(): { lessons: readonly Lesson[]; results: readonly Result[] } | undefined {
  const lessons = useLessons();
  const { tested, query } = useTested();
  if (!isSettled(lessons) || (tested === undefined && !isSettled(query))) return undefined;
  return { lessons: lessons.data ?? [], results: (tested ?? []).flatMap(({ result }) => result ?? []) };
}

/** All of them are harmless to repeat: the app chooses the identifiers. */
export function useWriteLesson() {
  const client = useQueryClient();
  return useMemo(() => {
    const keep = async (change: (now: LessonRow[]) => LessonRow[]) => {
      // A read already under way would bring back the old values.
      await client.cancelQueries({ queryKey: LESSONS });
      client.setQueryData<LessonRow[]>(LESSONS, (now) => now && change(now));
      void client.invalidateQueries({ queryKey: LESSONS });
    };
    return {
      learn: async (lesson: Omit<LessonRow, 'created_at'>): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('lessons').upsert(lesson, { onConflict: 'user_id,id', ignoreDuplicates: true });
        if (error !== null) return error.message === 'too_many' ? 'lesson.full' : failed(status);
        await keep((now) => [{ ...lesson, created_at: new Date().toISOString() }, ...now.filter(({ id }) => id !== lesson.id)]);
        return null;
      },
      change: async (id: string, change: LessonChange): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('lessons').update(change).eq('id', id);
        if (error !== null) return failed(status);
        await keep((now) => now.map((row) => (row.id === id ? { ...row, ...change } : row)));
        return null;
      },
      forget: async (id: string): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('lessons').delete().eq('id', id);
        if (error !== null) return failed(status);
        await keep((now) => now.filter((row) => row.id !== id));
        return null;
      },
    };
  }, [client]);
}
