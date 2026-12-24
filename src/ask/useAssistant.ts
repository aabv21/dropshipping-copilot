import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { Asked, Reply as Said } from '../../supabase/functions/_shared/assistant/types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

/** What the server says, or why nothing came from it. With `lost`, nobody knows if it counted. */
export type Reply = Said | { kind: 'unavailable'; why: 'offline' | 'lost' };

const ASSISTANT = ['assistant'];

/** Whether there is an assistant, how many messages of the month the person used, and when they can write again if they can't now. */
export interface AssistantStatus { is_on: boolean; used: number; most: number; again_on: string | null }

export const useAssistantStatus = () => useQuery({
  queryKey: ASSISTANT,
  queryFn: async ({ signal }): Promise<AssistantStatus> => (await supabase.rpc('assistant_status').abortSignal(signal).single().throwOnError()).data,
});

/** Asks the assistant. It never fails: what went wrong is a reply too. */
export function useAskAssistant(): (asked: Asked, signal: AbortSignal) => Promise<Reply> {
  const client = useQueryClient();
  return async (asked, signal) => {
    if (isOffline()) return { kind: 'unavailable', why: 'offline' };
    const { data } = await supabase.functions.invoke<Said>('ask', { body: asked, signal });
    void client.invalidateQueries({ queryKey: ASSISTANT });
    return data ?? { kind: 'unavailable', why: 'lost' };
  };
}
