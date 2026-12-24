import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';

import type { Observation } from '../../supabase/functions/_shared/decision/facts.ts';
import { type Answers, QUESTIONS } from '../../supabase/functions/_shared/decision/score.ts';
import type { Case, Costs } from '../../supabase/functions/_shared/decision/verdict.ts';
import type { NICHES } from '../../supabase/functions/_shared/niches.ts';
import { dayOf, moveDay } from '../i18n/dates.ts';
import type { MessageKey } from '../i18n/index.ts';
import type { Database } from '../lib/database.types.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { readAll } from '../lib/readAll.ts';
import { supabase } from '../lib/supabase.ts';
import { useProductId } from '../products/useProducts.ts';
import type { Origin } from './links.ts';

type Tables = Database['public']['Tables'];
export type CheckRow = Omit<Tables['product_checks']['Row'], 'user_id' | 'created_at' | 'updated_at'> & { products: { name: string } };
export type SeenRow = Omit<Tables['observations']['Row'], 'user_id' | 'created_at'>;
type CheckChange = Omit<Tables['product_checks']['Update'], 'user_id' | 'product_id' | 'created_at' | 'updated_at'>;
export type Niche = (typeof NICHES)[number];

/** A product being checked: what was seen of it, what the person answered, and what it would cost them. */
export interface Check {
  id: string; name: string; nameThere: string | null; niche: Niche; origin: Origin;
  observations: Observation[]; answers: Answers; costs: Costs; permit: Case['permit'];
  dismissed: { day: string; why: string } | null;
}
/** What a person says a product is, before looking at any page. */
export type Described = Pick<Check, 'name' | 'nameThere' | 'niche' | 'origin'>;

const CHECKS = ['checks'];
const CHECK = 'product_id, name_there, niche, origin, q_video, q_home, q_price, q_big, q_parts, q_permit, q_brand, permit, price, cost, fees, shipping, back, arrives, resells, dismissed_on, dismissed_why, products(name)';
const SEEN = 'product_id, source, country, day, trend, rank, found, offers, low, high, ads';
/** Older than this, what was seen isn't even worth showing. */
const SEEN_DAYS = 90;

interface Rows { checks: CheckRow[]; seen: SeenRow[] }

function toCheck(row: CheckRow, seen: readonly SeenRow[]): Check {
  const { price, cost, fees, shipping, back, arrives, resells } = row;
  // The database only accepts, for each page, the answer that page gives, and the words of each list.
  const observations = seen.filter(({ product_id, source, country }) => product_id === row.product_id && (source.endsWith('_here') || country === row.origin)) as unknown as Observation[];
  return {
    id: row.product_id, name: row.products.name, nameThere: row.name_there, niche: row.niche as Niche, origin: row.origin as Origin, observations,
    answers: Object.fromEntries(QUESTIONS.flatMap((question) => (row[`q_${question}`] === null ? [] : [[question, row[`q_${question}`]]]))),
    costs: { price, cost, fees, shipping, back, arrives, resells },
    permit: row.permit as Check['permit'],
    dismissed: row.dismissed_on === null ? null : { day: row.dismissed_on, why: row.dismissed_why ?? 'other' },
  };
}
const toChecks = ({ checks, seen }: Rows) => checks.map((row) => toCheck(row, seen));

/** Every product the person has checked, the newest first. */
export const useChecks = () => useQuery({
  queryKey: CHECKS,
  queryFn: async ({ signal }): Promise<Rows> => {
    const since = moveDay(dayOf(new Date()), -SEEN_DAYS);
    const [checks, seen] = await Promise.all([
      readAll<CheckRow>((first, last) => supabase.from('product_checks').select(CHECK, { count: 'exact' }).order('created_at', { ascending: false }).order('product_id').range(first, last).abortSignal(signal).throwOnError()),
      readAll<SeenRow>((first, last) => supabase.from('observations').select(SEEN, { count: 'exact' }).gte('day', since).order('created_at').order('product_id').order('source').order('country').range(first, last).abortSignal(signal).throwOnError()),
    ]);
    return { checks, seen };
  },
  select: toChecks,
});

const isSameLook = (a: SeenRow, b: SeenRow) => a.product_id === b.product_id && a.source === b.source && a.country === b.country && a.day === b.day;
export const failed = (status: number): MessageKey => (status === 0 ? 'save.unsure' : 'save.failed');
const describe = ({ nameThere, niche, origin }: Described) => ({ name_there: nameThere, niche, origin });

/** All of them are harmless to repeat. What the database saved takes the place of what was on screen, with nothing to wait for. */
export function useWriteCheck() {
  const client = useQueryClient();
  const productId = useProductId();
  return useMemo(() => {
    const keep = async (change: (now: Rows) => Rows) => {
      // A read already under way would bring back the old values.
      await client.cancelQueries({ queryKey: CHECKS });
      client.setQueryData<Rows>(CHECKS, (now) => now && change(now));
      void client.invalidateQueries({ queryKey: CHECKS });
    };
    const put = (row: CheckRow) => keep(({ checks, seen }) => ({ seen, checks: checks.some(({ product_id }) => product_id === row.product_id) ? checks.map((other) => (other.product_id === row.product_id ? row : other)) : [row, ...checks] }));

    const save = async (id: string, change: CheckChange): Promise<MessageKey | null> => {
      if (isOffline()) return 'save.offline';
      const { data, error, status } = await supabase.from('product_checks').update(change).eq('product_id', id).select(CHECK).single();
      if (error !== null) return failed(status);
      await put(data);
      return null;
    };
    return {
      save,
      /** Adds the product if it is new. One that was already being checked keeps everything known about it. */
      start: async (described: Described): Promise<{ id: string } | { error: MessageKey }> => {
        const product = await productId({ id: '', name: described.name });
        if ('error' in product) return product;
        const { data, error, status } = await supabase.from('product_checks').upsert({ product_id: product.id, ...describe(described) }, { onConflict: 'user_id,product_id' }).select(CHECK).single();
        if (error !== null) return { error: failed(status) };
        await put(data);
        return { id: product.id };
      },
      describe: async (id: string, described: Described): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const { error, status } = await supabase.from('products').update({ name: described.name }).eq('id', id);
        if (error !== null) return error.code === '23505' ? 'product.name.taken' : failed(status);
        void client.invalidateQueries({ queryKey: ['products'] });
        return save(id, describe(described));
      },
      /** What was seen today. Looking again on the same day takes its place. */
      observe: async (id: string, looks: readonly (Partial<SeenRow> & Pick<SeenRow, 'source' | 'country'>)[]): Promise<MessageKey | null> => {
        if (isOffline()) return 'save.offline';
        const day = dayOf(new Date());
        const rows = looks.map((look): SeenRow => ({ trend: null, rank: null, found: null, offers: null, low: null, high: null, ads: null, ...look, product_id: id, day }));
        const { error, status } = await supabase.from('observations').upsert(rows, { onConflict: 'user_id,product_id,source,country,day' });
        if (error !== null) return failed(status);
        await keep(({ checks, seen }) => ({ checks, seen: [...seen.filter((old) => !rows.some((row) => isSameLook(row, old))), ...rows] }));
        return null;
      },
    };
  }, [client, productId]);
}
