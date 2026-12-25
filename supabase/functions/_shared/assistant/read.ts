import type { Known } from '../ask/facts.ts';
import { aroundMonth, moveDay } from '../days.ts';
import { budgetOf, type CampaignColumns, type CheckColumns, isLate, judging, knownProduct, type OrderDays, ownFigures, type SeenColumns, type TestColumns, testedOf, toCheck } from '../known.ts';
import type { Lesson, Result } from '../lessons.ts';
import { readAll } from '../readAll.ts';
import { Failure } from './meter.ts';
import type { Fetch } from './types.ts';

/** All that the assistant can know of a person. */
export interface Business { known: Known; lessons: readonly Lesson[]; results: readonly Result[] }

interface Profile { timezone: string | null; niches_never: string[]; monthly_test_budget: number | null; max_loss_per_test: number | null }
type Entry = Known['entries'][number];
type Order = Known['orders'][number];
/** Some twice: from a day, and to another. */
type Search = readonly (readonly [name: string, value: string])[];
type LessonColumns = Omit<Lesson, 'created_on'> & { created_at: string };

const ENTRY = 'id,type,day,main_minor,order_id,product_id,reverses';
const ORDER = 'id,product_id,units,amount_minor,state,placed_on,delivered_on,returned_on,campaign_id,ad_number';
const CAMPAIGN = 'id,ads(number,angle,used,spent_minor,contacts,stopped_on)';
const TEST = 'id,product_id,loss_limit,daily,started_on,stopped_on,own_budget,ads_complete_to,reason,price:snapshot->costs->price';
const CHECK = 'product_id,name_there,niche,origin,q_video,q_home,q_price,q_big,q_parts,q_permit,q_brand,permit,price,cost,fees,shipping,back,arrives,resells,dismissed_on,dismissed_why,products(name)';
const SEEN = 'product_id,source,country,day,trend,rank,found,offers,low,high,ads';
const LESSON = 'id,kind,niche,price_from,points,text,other_way,source,reason,state,created_at';
/** Older than this, the screens don't look at what was seen either. */
const SEEN_DAYS = 90;

/** The day of a moment where the person is. Without a place, or with one nobody knows, in Bogotá. */
function dayAt(moment: string, timezone: string | null): string {
  const say = (timeZone: string) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(moment));
  try { return say(timezone ?? 'America/Bogota'); } catch { return say('America/Bogota'); }
}

/**
 * What the screens read, asked for in the name of the person: the database gives each one only what is theirs. The figures come from the
 * same rules (`_shared/known.ts`), so both say the same.
 */
export async function readBusiness(today: string, { fetch, url, headers, signal }: { fetch: Fetch; url: string; headers: Record<string, string>; signal: AbortSignal }): Promise<Business> {
  const get = async (table: string, search: Search, more: Record<string, string>) => {
    const response = await fetch(`${url}/rest/v1/${table}?${new URLSearchParams(search.map((pair) => [...pair])).toString()}`, { signal, headers: { ...headers, ...more } }).catch(() => { throw new Failure('data silent'); });
    if (!response.ok) throw new Failure(`data ${String(response.status)}`);
    return response;
  };
  const all = <T>(table: string, select: string, order: string, ...search: Search) => readAll<T>(async (from, to) => {
    const response = await get(table, [['select', select], ['order', order], ...search, ['offset', String(from)], ['limit', String(to - from + 1)]], { prefer: 'count=exact' });
    const count = Number(response.headers.get('content-range')?.split('/')[1]);
    // With no total there is no way to know that all of them came.
    if (!Number.isInteger(count)) throw new Failure('data shape');
    return { data: await response.json() as unknown[], count };
  });

  const months = aroundMonth(today.slice(0, 7));
  const [profile, entries, orders, open, tests, campaigns, rows, seen, names, lessonRows] = await Promise.all([
    get('profiles', [['select', 'timezone,niches_never,monthly_test_budget,max_loss_per_test']], { accept: 'application/vnd.pgrst.object+json' }).then((response) => response.json() as Promise<Profile>),
    all<Entry>('ledger_entries', ENTRY, 'created_at,id', ['day', `gte.${months.from}`], ['day', `lte.${months.to}`]),
    all<Order>('orders', ORDER, 'created_at,id', ['or', `(${['placed_on', 'delivered_on', 'returned_on', 'cancelled_on'].map((day) => `and(${day}.gte.${months.from},${day}.lte.${months.to})`).join(',')})`]),
    all<OrderDays>('orders', 'state,placed_on,shipped_on,delivered_on,returned_on,cancelled_on', 'created_at,id', ['state', 'in.(placed,shipped)']),
    all<TestColumns>('product_tests', TEST, 'started_on.desc,id'),
    all<CampaignColumns>('campaigns', CAMPAIGN, 'created_at.desc,id'),
    all<CheckColumns>('product_checks', CHECK, 'created_at.desc,product_id'),
    all<SeenColumns>('observations', SEEN, 'created_at,product_id,source,country', ['day', `gte.${moveDay(today, -SEEN_DAYS)}`]),
    all<{ id: string; name: string }>('products', 'id,name', 'created_at.desc,id'),
    all<LessonColumns>('lessons', LESSON, 'created_at.desc,id'),
  ]);

  // A test looks at everything of its product since it began, also from before those months.
  const since = tests.map(({ started_on }) => started_on).sort()[0];
  const tried = `in.(${[...new Set(tests.map(({ product_id }) => product_id))].join(',')})`;
  const [testEntries, testOrders] = since === undefined ? [[], []] : await Promise.all([
    all<Entry>('ledger_entries', ENTRY, 'created_at,id', ['product_id', tried], ['day', `gte.${since}`]),
    all<Order>('orders', ORDER, 'created_at,id', ['product_id', tried], ['placed_on', `gte.${since}`]),
  ]);

  const checks = rows.map((row) => toCheck(row, seen));
  const own = ownFigures(entries, orders, { from: months.from, to: today });
  const tested = testedOf(tests, { checks, entries: testEntries, orders: testOrders, campaigns, own, today });
  const results = tested.flatMap(({ result }) => result ?? []);
  const lessons = lessonRows.map(({ created_at, ...row }) => ({ ...row, created_on: dayAt(created_at, profile.timezone) }));
  const judge = judging({ own, lessons, results, never: profile.niches_never, today });
  return {
    lessons, results,
    known: {
      today, from: months.from, entries, orders, tested,
      late: open.filter((order) => isLate(order, today)).length,
      budget: budgetOf(profile, entries, tested, today.slice(0, 7)),
      products: checks.map((check) => knownProduct(check, judge)),
      names: new Map(names.map(({ id, name }) => [id, name])),
    },
  };
}
