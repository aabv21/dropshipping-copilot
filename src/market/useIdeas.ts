import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import type { MessageKey } from '../i18n/index.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import type { IdeaList } from './ideas.ts';
import { failed } from './useChecks.ts';

const IDEAS = ['ideas'];

/** The lists the person pasted, of every page. */
export const useIdeas = () => useQuery({
  queryKey: IDEAS,
  queryFn: ({ signal }) => readAll<IdeaList>((first, last) => supabase.from('idea_lists').select('page, day, names', { count: 'exact' }).order('day').order('page').range(first, last).abortSignal(signal).throwOnError()),
});

/** Both are harmless to repeat. */
export function useWriteIdeas() {
  const client = useQueryClient();
  return useMemo(() => {
    const keep = async (gone: Omit<IdeaList, 'names'>, added: readonly IdeaList[]) => {
      // A read already under way would bring back the old values.
      await client.cancelQueries({ queryKey: IDEAS });
      client.setQueryData<IdeaList[]>(IDEAS, (now) => now && [...now.filter(({ page, day }) => page !== gone.page || day !== gone.day), ...added]);
      void client.invalidateQueries({ queryKey: IDEAS });
    };
    return {
      /** One that is already there, of that page and day, is replaced only if the person knows of it. */
      paste: async (list: IdeaList, isKnown: boolean): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const table = supabase.from('idea_lists');
        const { error, status } = await (isKnown ? table.upsert(list, { onConflict: 'user_id,page,day' }) : table.insert(list));
        if (error?.code === '23505') {
          await client.refetchQueries({ queryKey: IDEAS });
          const there = client.getQueryData<IdeaList[]>(IDEAS)?.find(({ page, day }) => page === list.page && day === list.day);
          // The same one is what was sent before, when its answer was lost.
          return there?.names.join('\n') === list.names.join('\n') ? null : 'ideas.taken';
        }
        if (error !== null) return failed(status);
        await keep(list, [list]);
        return null;
      },
      drop: async ({ page, day }: Omit<IdeaList, 'names'>): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error } = await supabase.from('idea_lists').delete().eq('page', page).eq('day', day);
        if (error !== null) return 'time.delete.failed';
        await keep({ page, day }, []);
        return null;
      },
    };
  }, [client]);
}
