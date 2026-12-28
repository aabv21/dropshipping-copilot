import { useQuery, useQueryClient } from '@tanstack/react-query';

import type { Asked, DraftAsked, DraftReply, PhotoAsked, PhotoReply, Reply as Said } from '../../supabase/functions/_shared/assistant/types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';

/** What the server says, or why nothing came from it. With `lost`, nobody knows if it counted. */
interface Unsaid { kind: 'unavailable'; why: 'offline' | 'lost' }
export type Reply = Said | Unsaid;
export type DraftsReply = DraftReply | Unsaid;
export type SeenReply = PhotoReply | Unsaid;

const ASSISTANT = ['assistant'];

/** Whether there is an assistant, how many messages of the month the person used, and when they can write again if they can't now. The same for the ads it writes and the photos it looks at. */
export interface AssistantStatus {
  is_on: boolean; used: number; most: number; again_on: string | null; drafts_used: number; drafts_most: number; drafts_again_on: string | null;
  photos_used: number; photos_most: number; photos_again_on: string | null;
}

export const useAssistantStatus = () => useQuery({
  queryKey: ASSISTANT,
  queryFn: async ({ signal }): Promise<AssistantStatus> => (await supabase.rpc('assistant_status').abortSignal(signal).single().throwOnError()).data,
});

/** Asks our server. It never fails: what went wrong is a reply too. */
function useServer<Back>(name: 'ask' | 'draft' | 'photo'): (sent: object, signal?: AbortSignal) => Promise<Back | Unsaid> {
  const client = useQueryClient();
  return async (sent, signal) => {
    if (isOffline()) return { kind: 'unavailable', why: 'offline' };
    const { data } = await supabase.functions.invoke<Back>(name, { body: sent, ...(signal !== undefined && { signal }) });
    void client.invalidateQueries({ queryKey: ASSISTANT });
    return data ?? { kind: 'unavailable', why: 'lost' };
  };
}
export const useAskAssistant = (): ((asked: Asked, signal: AbortSignal) => Promise<Reply>) => useServer<Said>('ask');
/** The three ads of a campaign. */
export const useAskDrafts = (): ((asked: DraftAsked) => Promise<DraftsReply>) => useServer<DraftReply>('draft');
/** What product is in a photo. */
export const useAskPhoto = (): ((asked: PhotoAsked) => Promise<SeenReply>) => useServer<PhotoReply>('photo');
