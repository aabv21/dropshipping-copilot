import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import { dayAt, daysBetween, moveDay } from '../../supabase/functions/_shared/days.ts';
import type { MetaAsk, MetaReply } from '../../supabase/functions/_shared/meta/attend.ts';
import type { Why } from '../../supabase/functions/_shared/meta/graph.ts';
import type { Currency } from '../../supabase/functions/_shared/money.ts';
import { readAll } from '../../supabase/functions/_shared/readAll.ts';
import { CAMPAIGNS } from '../campaigns/useCampaign.ts';
import type { MessageKey } from '../i18n/index.ts';
import { failureOf } from '../ledger/failure.ts';
import { ENTRIES } from '../ledger/useEntries.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAgain } from '../lib/readAgain.ts';
import { supabase } from '../lib/supabase.ts';
import { TESTS } from '../trials/useTests.ts';

type Tables = Database['public']['Tables'];
type Functions = Database['public']['Functions'];
export type MetaRow = Omit<Tables['meta_links']['Row'], 'user_id' | 'asked_at' | 'currency' | 'trouble'> & { currency: Currency | null; trouble: 'key' | 'account' | null };
/** An ad of Meta. `place` is null until somebody says what it is. */
export type MetaAdRow = Omit<Tables['meta_ads']['Row'], 'user_id' | 'place' | 'seen_at'> & { place: 'product' | 'none' | 'out' | null };
export type MetaDayRow = Omit<Tables['meta_days']['Row'], 'user_id' | 'currency'> & { currency: Currency };
/** With no product, it is of none in particular. The database says so too, but its types don't. */
export type ApartRow = Omit<Functions['meta_apart']['Returns'][number], 'product_id'> & { product_id: string | null };
/** Why Meta's answer didn't come. */
export type No = { kind: 'no'; why: Why | 'offline'; extra?: string[] };

/** Everything that Meta said is kept under it. */
export const META = ['meta'];
/** Not under it: reading them asks Meta. */
const ACCOUNTS = ['ad-accounts'];
const LINK = 'has_key, key_ends_on, account, account_name, currency, timezone, since, read_at, trouble, trouble_at';
/** How far back the ads are shown. */
const SHOWN_DAYS = 90;
/** From this many days before a key ends, it is said. The notice follows the same rule. */
const SOON_DAYS = 7;
const QUIET_MS = 2 * 86_400_000;

/** The ad account, or null. A key that was refused leaves a row with nothing in it. */
export const useMeta = () => useQuery({
  queryKey: META,
  queryFn: async ({ signal }): Promise<MetaRow | null> => {
    const { data } = await supabase.from('meta_links').select(LINK).abortSignal(signal).maybeSingle().throwOnError();
    return data === null || !data.has_key ? null : data as MetaRow;
  },
});

/** The first day that is shown. */
export const shownSince = ({ since, timezone }: MetaRow) => [since ?? '', moveDay(dayAt(new Date(), timezone), -SHOWN_DAYS)].sort().at(-1) ?? '';
/** Nothing was read for days, and Meta gave no reason: its answers may be failing. The notice follows the same rule. */
export const isQuiet = ({ read_at: at, trouble }: MetaRow) => trouble !== 'key' && at !== null && Date.now() - Date.parse(at) >= QUIET_MS;
/** The key ends soon, or has ended. */
export const endsSoon = ({ key_ends_on: ends, timezone }: MetaRow) => ends !== null && daysBetween(dayAt(new Date(), timezone), ends) <= SOON_DAYS;

/** Each ad with what it took and brought in the days that are shown, from the one that spent most. In pesos, or in dollars when a day has no rate. */
export interface MetaAd extends MetaAdRow { minor: number; currency: Currency; chats: number; clicks: number }
/** What some days add up to. */
export function sumOf(days: readonly MetaDayRow[]): Pick<MetaAd, 'minor' | 'currency' | 'chats' | 'clicks'> {
  const isKnown = days.every(({ main_minor: main }) => main !== null);
  const total = { minor: 0, currency: isKnown ? 'COP' as const : 'USD' as const, chats: 0, clicks: 0 };
  for (const { amount_minor: amount, main_minor: main, currency, chats, clicks } of days) {
    // A day in pesos among others with no rate can't be added to them.
    total.minor += isKnown ? main ?? 0 : currency === 'USD' ? amount : 0;
    total.chats += chats;
    total.clicks += clicks;
  }
  return total;
}

export const useMetaAds = (isConnected = true) => useQuery({
  queryKey: [...META, 'ads'],
  queryFn: !isConnected ? skipToken : ({ signal }) => readAll<MetaAdRow>((first, last) => supabase.from('meta_ads').select('meta_ad, name, place, product_id, ad_number', { count: 'exact' }).order('meta_ad').range(first, last).abortSignal(signal).throwOnError()),
});
const DAY = 'meta_ad, day, amount_minor, currency, main_minor, chats, clicks';
/** The days since `since`. Of an ad that waits, all since `first`: what it spent keeps the days of a test from being complete, however long ago it was. */
export const useMetaDays = (since: string, first: string) => useQuery({
  queryKey: [...META, 'days', since],
  queryFn: async ({ signal }) => (await Promise.all([
    readAll<MetaDayRow>((from, to) => supabase.from('meta_days').select(DAY, { count: 'exact' }).gte('day', since).order('day').order('meta_ad').range(from, to).abortSignal(signal).throwOnError()),
    first >= since ? [] : readAll<MetaDayRow>((from, to) => supabase.from('meta_days').select(`${DAY}, meta_ads!inner()`, { count: 'exact' }).is('meta_ads.place', null).gte('day', first).lt('day', since).order('day').order('meta_ad').range(from, to).abortSignal(signal).throwOnError()),
  ])).flat(),
});

export function adsWith(ads: readonly MetaAdRow[], days: readonly MetaDayRow[]): MetaAd[] {
  const byAd = new Map<string, MetaDayRow[]>();
  for (const day of days) byAd.set(day.meta_ad, [...byAd.get(day.meta_ad) ?? [], day]);
  return ads.flatMap((ad) => {
    const own = byAd.get(ad.meta_ad);
    return own === undefined ? [] : [{ ...ad, ...sumOf(own) }];
  }).sort((a, b) => b.minor - a.minor || a.name.localeCompare(b.name));
}

/** Who says what a product spends, when it isn't the person. `hasEach` is that it is known what each of its ads took. */
export function useByMeta(product: string): { meta: MetaRow; hasEach: boolean } | null {
  const { data: meta = null } = useMeta();
  const { data: ads = [] } = useMetaAds(meta !== null);
  const own = ads.filter(({ product_id: of }) => of === product);
  if (meta === null || meta.read_at === null || meta.trouble === 'key' || isQuiet(meta) || own.length === 0) return null;
  return { meta, hasEach: own.some(({ ad_number: number }) => number !== null) };
}

/** The days when Meta says more than the person wrote. With no product, theirs is compared with what several spent. */
export const useApart = (isConnected = true) => useQuery({
  queryKey: [...META, 'apart'],
  queryFn: !isConnected ? skipToken : async ({ signal }): Promise<ApartRow[]> => (await supabase.rpc('meta_apart').abortSignal(signal).throwOnError()).data,
});

async function askMeta(asked: MetaAsk): Promise<MetaReply | No> {
  if (isOffline()) return { kind: 'no', why: 'offline' };
  const { data } = await supabase.functions.invoke<MetaReply>('meta', { body: asked });
  return data ?? { kind: 'no', why: 'failed' };
}

/** The ad accounts that the key sees. They come with the answer to the key, and are asked again only by who comes back later. */
export const useAccounts = (hasKey: boolean) => useQuery({
  queryKey: ACCOUNTS,
  queryFn: hasKey ? () => askMeta({ do: 'accounts' }) : skipToken,
});

/** What changes something here. Each one may move money in or out of the accounts, so all that shows them is read again. */
export function useWriteMeta() {
  const client = useQueryClient();
  return useMemo(() => {
    const refresh = () => readAgain(client, META, ENTRIES, TESTS, CAMPAIGNS);
    const write = async (ask: () => PromiseLike<{ error: { message: string } | null; status: number }>): Promise<MessageKey | null> => {
      if (isOffline()) return 'save.offline';
      const failure = failureOf(await ask());
      // After a failure too: it may have been said on another device.
      const lists = refresh();
      if (failure === null) await lists;
      return failure;
    };
    return {
      /** The key goes to our server and isn't kept anywhere else. */
      ask: async (asked: MetaAsk): Promise<MetaReply | No> => {
        const reply = await askMeta(asked);
        if (reply.kind === 'accounts') client.setQueryData(ACCOUNTS, reply);
        await refresh();
        return reply;
      },
      place: (ads: readonly string[], place: 'product' | 'none' | 'out', product?: string, number?: number) =>
        write(() => supabase.rpc('place_meta_ads', { p_ads: [...ads], p_place: place, ...(product !== undefined && { p_product: product }), ...(number !== undefined && { p_number: number }) })),
      tell: (product: string | null, days: readonly string[], answer: 'meta' | 'both' | 'kept') =>
        write(() => supabase.rpc('tell_meta_days', { p_product: product as string, p_days: [...days], p_answer: answer })),
      close: async () => {
        const failure = await write(() => supabase.rpc('close_meta'));
        if (failure === null) client.removeQueries({ queryKey: ACCOUNTS });
        return failure;
      },
    };
  }, [client]);
}
