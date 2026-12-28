import { skipToken, useMutation, useMutationState, useQuery, useQueryClient } from '@tanstack/react-query';

import type { DraftAsked } from '../../supabase/functions/_shared/assistant/types.ts';
import { type DraftsReply, useAskDrafts } from '../ask/useAssistant.ts';
import type { AdRow, ShownAd } from './useCampaign.ts';

/** An ad that the assistant wrote and nobody uses yet, with what the app proposed when it was asked for. `written_by` changes if the person changes it. */
export type Draft = Pick<AdRow, 'number' | 'text' | 'title' | 'written_by' | 'proposed'>;
/** `unfit` is how many of them couldn't be shown. */
export interface Drafts { ads: Draft[]; unfit: number }
interface Asking { asked: DraftAsked; ads: readonly ShownAd[] }

/**
 * What the assistant wrote for a campaign, on this device until the person decides: there are only a few a month, so going to another page or
 * closing the app loses none. `last` is how the last time went, also when it was asked before leaving the page.
 */
export function useDrafts(campaign: string) {
  const client = useQueryClient();
  const write = useAskDrafts();
  const key = ['drafts', campaign];
  const { data: drafts = null } = useQuery<Drafts | null>({ queryKey: key, queryFn: skipToken });
  const keep = (next: Drafts | null) => { client.setQueryData<Drafts | null>(key, next === null || next.ads.length === 0 ? null : next); };
  // With no connection it has to say so, not wait for one.
  const { mutate } = useMutation({
    mutationKey: key, networkMode: 'always', mutationFn: ({ asked }: Asking) => write(asked),
    onSuccess: (reply, { ads }) => {
      if (reply.kind !== 'drafts') return;
      const written = ads.flatMap(({ number, own }): Draft[] => {
        const ad = reply.ads[number - 1];
        return ad ? [{ number, ...ad, written_by: 'assistant', proposed: own.proposed }] : [];
      });
      keep({ ads: written, unfit: ads.length - written.length });
    },
  });
  const last = useMutationState({ filters: { mutationKey: key }, select: ({ state }) => ({ isWriting: state.status === 'pending', reply: state.data as DraftsReply | undefined, asked: (state.variables as Asking | undefined)?.asked }) }).at(-1);
  return { drafts, keep, last, ask: mutate };
}
