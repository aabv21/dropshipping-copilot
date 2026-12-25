import { type QueryClient, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState } from 'react';

import { type Ad, adsFrom, type Angle, type Answers } from '../../supabase/functions/_shared/campaign/write.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { supabase } from '../lib/supabase.ts';
import { type Check, failed } from '../market/useChecks.ts';
import { useTests } from '../trials/useTests.ts';

type Tables = Database['public']['Tables'];
export type AdRow = Omit<Tables['ads']['Row'], 'user_id' | 'campaign_id' | 'number' | 'angle' | 'written_by'> & { number: Ad['number']; angle: Angle; written_by: 'app' | 'person' | 'assistant' };
export type CampaignRow = Omit<Tables['campaigns']['Row'], 'user_id' | 'created_at' | 'updated_at' | 'channel' | 'arrives'> & { channel: Answers['channel'] | null; arrives: Answers['arrives'] | null; ads: AdRow[] };
export type CampaignChange = Partial<Omit<CampaignRow, 'id' | 'product_id' | 'ads'>>;
/** An ad as it is shown, with what the app would write now in its place. */
export type ShownAd = AdRow & { own: Pick<AdRow, 'text' | 'title' | 'proposed'> };
/** The person wrote it from other answers, or with another price. */
export const isOld = ({ written_by, proposed, own }: ShownAd) => written_by !== 'app' && proposed !== own.proposed;

const CAMPAIGNS = ['campaigns'];
const COLUMNS = 'id, product_id, problem, does, seen, brings, channel, on_delivery, arrives, loss_limit, daily, ads(number, angle, text, title, used, written_by, proposed, spent_minor, contacts, counted_on, stopped_on)';
const NOTHING: Omit<CampaignRow, 'id' | 'product_id' | 'ads'> = { problem: '', does: '', seen: '', brings: '', channel: null, on_delivery: null, arrives: null, loss_limit: null, daily: null };

/** What the person told of every product to make its ads, the newest first. One whose test began has the id of that test. */
export const useCampaigns = () => useQuery({
  queryKey: CAMPAIGNS,
  queryFn: ({ signal }) => readAll<CampaignRow>((first, last) => supabase.from('campaigns').select(COLUMNS, { count: 'exact' }).order('created_at', { ascending: false }).order('id').range(first, last).abortSignal(signal).throwOnError()),
});

/** What the ads need, or null while something of it wasn't said. */
export function answersOf({ problem, does, seen, brings, channel, on_delivery: onDelivery, arrives }: CampaignRow): Answers | null {
  return does === '' || channel === null || onDelivery === null || arrives === null ? null : { problem, does, seen, brings, channel, onDelivery, arrives };
}

/** The three ads before they are published: those of the app follow the answers and the price, and those of the person stay as they wrote them. */
export function adsOf({ ads }: CampaignRow, answers: Answers, { name, costs: { price } }: Pick<Check, 'name' | 'costs'>): ShownAd[] {
  return adsFrom(answers, { name, price }).map(({ number, angle, text, title }) => {
    const own = { text, title, proposed: `${title}\n${text}` };
    const row = ads.find((ad) => ad.number === number);
    if (row === undefined) return { number, angle, ...own, own, used: true, written_by: 'app', spent_minor: null, contacts: null, counted_on: null, stopped_on: null };
    return row.written_by === 'app' ? { ...row, ...own, own } : { ...row, own };
  });
}

/** The ads of a product that were out on a day: those of the last test that had begun by then, if it wasn't over. */
export function useAdsOn(productId: string, day: string): CampaignRow | undefined {
  const { data: campaigns = [] } = useCampaigns();
  const { data: tests = [] } = useTests();
  const test = day === '' ? undefined : tests.find(({ product_id, started_on, stopped_on }) => product_id === productId && started_on <= day && (stopped_on === null || day <= stopped_on));
  return campaigns.find(({ id }) => id === test?.id);
}

/** Changes what the lists have right away, and reads them again. */
async function keep(client: QueryClient, change: (now: CampaignRow[]) => CampaignRow[]) {
  // A read already under way would bring back the old values.
  await client.cancelQueries({ queryKey: CAMPAIGNS });
  client.setQueryData<CampaignRow[]>(CAMPAIGNS, (now) => now && change(now));
  void client.invalidateQueries({ queryKey: CAMPAIGNS });
}

/** Saves some ads of a campaign, each one whole. */
export function useWriteAds() {
  const client = useQueryClient();
  return useCallback(async (id: string, rows: readonly AdRow[]): Promise<MessageKey | null> => {
    if (isOffline()) return 'save.offline';
    const { error, status } = await supabase.from('ads').upsert(rows.map((ad) => ({ ...ad, campaign_id: id })), { onConflict: 'user_id,campaign_id,number' });
    if (error !== null) return failed(status);
    await keep(client, (all) => all.map((one) => (one.id === id ? { ...one, ads: [...one.ads.filter(({ number }) => !rows.some((ad) => ad.number === number)), ...rows] } : one)));
    return null;
  }, [client]);
}

/** The ads being prepared for a product: `campaign` is null until something is said. Undefined until it is known. */
export function useCampaign(productId: string | undefined) {
  const client = useQueryClient();
  const write = useWriteAds();
  const { data: campaigns } = useCampaigns();
  const { data: tests } = useTests();
  // One per screen, so saving again after a lost answer can't make two.
  const [fresh] = useState(() => crypto.randomUUID());
  const campaign = campaigns === undefined || tests === undefined ? undefined : campaigns.find(({ id, product_id }) => product_id === productId && !tests.some((test) => test.id === id)) ?? null;
  return useMemo(() => ({
    campaign,
    save: async (change: CampaignChange): Promise<MessageKey | null> => {
      if (isOffline()) return 'save.offline';
      const { ads, ...now } = campaign ?? { ...NOTHING, id: fresh, product_id: productId ?? '', ads: [] };
      const row = { ...now, ...change };
      const { error, status } = await supabase.from('campaigns').upsert(row, { onConflict: 'user_id,id' });
      if (error !== null) return failed(status);
      await keep(client, (all) => (all.some(({ id }) => id === row.id) ? all.map((one) => (one.id === row.id ? { ...one, ...row } : one)) : [{ ...row, ads }, ...all]));
      return null;
    },
    saveAds: (shown: readonly ShownAd[]) => write(campaign?.id ?? fresh, shown.map((ad): AdRow => {
      const row: AdRow & Partial<ShownAd> = { ...ad };
      delete row.own;
      return row;
    })),
  }), [campaign, client, fresh, productId, write]);
}
