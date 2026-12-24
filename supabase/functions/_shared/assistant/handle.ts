import { daysBetween, moveDay } from '../days.ts';
import { replyTo } from './loop.ts';
import { Failure, meter } from './meter.ts';
import { readBusiness } from './read.ts';
import { type Asked, type Fetch, MOST_ANSWER, MOST_TEXT, MOST_TURNS, type Reply } from './types.ts';

// One message, from the browser to the answer. It keeps nothing of it: only how many there were, how each one ended and what it cost.

/** Someone is waiting. The database says how it ended with a little more time. */
const PATIENCE_MS = 20_000;
const CLOSE_MS = 5_000;
/** The longest message with its turns fits twice. */
const MOST_BODY = 40_000;

const isText = (value: unknown, least: number, most: number): value is string => typeof value === 'string' && value.trim().length >= least && value.length <= most;
const isDay = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && moveDay(value, 0) === value;

/** An email or a cell phone that someone wrote in their message isn't needed to answer it. */
const masked = (text: string) => text.replace(/[^\s@<>]{1,64}@[^\s@<>]{1,255}/g, '(…@…)').replace(/(?<!\d)3\d{2}[ -]?\d{3}[ -]?\d{4}(?!\d)/g, '(…)');

/** What was asked, or null if it isn't something the app sends. */
function read(body: string, now: Date): Asked | null {
  if (body.length > MOST_BODY) return null;
  let given: unknown;
  try { given = JSON.parse(body); } catch { return null; }
  if (typeof given !== 'object' || given === null) return null;
  const { text, turns, place, product, locale, today } = given as Record<string, unknown>;
  if (!isText(text, 1, MOST_TEXT) || (locale !== 'es' && locale !== 'en') || typeof place !== 'string' || !/^\/[a-z/]{0,40}$/.test(place)) return null;
  if (product !== null && (typeof product !== 'string' || !/^[0-9a-f-]{36}$/i.test(product))) return null;
  // It is their day, which at most is the one before or after.
  if (!isDay(today) || Math.abs(daysBetween(now.toISOString().slice(0, 10), today)) > 1) return null;
  if (!Array.isArray(turns) || turns.length > MOST_TURNS) return null;
  const read = turns.map((turn: unknown) => {
    const { asked, answered } = (turn ?? {}) as Record<string, unknown>;
    return isText(asked, 1, MOST_TEXT) && isText(answered, 0, MOST_ANSWER) ? { asked: masked(asked), answered: masked(answered) } : null;
  });
  return read.includes(null) ? null : { text: masked(text), turns: read.filter((turn) => turn !== null), place, product, locale, today };
}

export async function handle(request: Request, setting: (name: string) => string, fetch: Fetch): Promise<Response> {
  const app = setting('APP_ORIGIN');
  if (app === '' || request.headers.get('origin') !== app) return new Response(null, { status: 403 });
  const headers = { 'access-control-allow-origin': app, vary: 'origin' };
  const only = (status: number) => new Response(null, { status, headers });
  const say = (reply: Reply) => Response.json(reply, { headers });
  if (request.method === 'OPTIONS') {
    // The app's library adds headers from one version to the next. Only the app gets this far, so it may send the ones it asks for.
    const asked = request.headers.get('access-control-request-headers') ?? 'authorization, apikey, content-type, x-client-info';
    return new Response(null, { status: 204, headers: { ...headers, 'access-control-allow-headers': asked, 'access-control-allow-methods': 'POST' } });
  }
  if (request.method !== 'POST') return only(405);

  const url = setting('SUPABASE_URL');
  const authorization = request.headers.get('authorization') ?? '';
  const asPerson = { apikey: setting('SUPABASE_ANON_KEY'), authorization };
  /** The database, as the only one who counts the messages. */
  const count = (name: string, body: object, signal: AbortSignal) => {
    const key = setting('SUPABASE_SERVICE_ROLE_KEY');
    return fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', signal, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };

  const started = Date.now();
  const patience = new AbortController();
  const timer = setTimeout(() => { patience.abort(); }, PATIENCE_MS);
  const { signal } = patience;
  const money = meter();
  const write = (outcome: string, why?: string) => { console.log(JSON.stringify({ outcome, ...(why !== undefined && { why }), cost_micros: money.total(), ms: Date.now() - started })); };
  /** The person whose message has to be closed. */
  let taken: string | null = null;
  let reply: Reply = { kind: 'unavailable', why: 'failed' };
  let why: string | undefined;
  try {
    if (!authorization.startsWith('Bearer ')) return only(401);
    const user = await fetch(`${url}/auth/v1/user`, { signal, headers: asPerson });
    if (user.status >= 500) throw new Failure(`session ${String(user.status)}`);
    if (!user.ok) return only(401);
    const { id } = await user.json() as { id: string };
    const asked = read(await request.text(), new Date());
    if (asked === null) return only(400);

    const keys = { jev: setting('TYPESAFE_API_KEY'), claude: setting('ANTHROPIC_API_KEY') };
    if (keys.jev === '' || keys.claude === '') return say({ kind: 'unavailable', why: 'off' });
    const take = await count('take_message', { p_user: id }, signal);
    const answer = take.ok ? await take.json() as unknown : `count ${String(take.status)}`;
    if (answer === 'off' || answer === 'cap' || answer === 'month' || answer === 'today') return say({ kind: 'unavailable', why: answer });
    if (answer !== 'ok') throw new Failure(String(answer));
    taken = id;
    reply = await replyTo(asked, () => readBusiness(asked.today, { fetch, url, headers: asPerson, signal }), keys, { fetch, signal, meter: money });
  } catch (error) {
    // Only our own words: any other error could carry a piece of what was sent.
    why = error instanceof Failure ? error.message : 'error';
  } finally {
    clearTimeout(timer);
  }

  const outcome = reply.kind === 'answer' ? 'answered' : reply.kind === 'refused' ? 'refused' : 'failed';
  if (taken !== null) {
    // If this fails, the message stays counted as if it had cost the most: never less than it did.
    const closed = await count('close_message', { p_user: taken, p_outcome: outcome, p_cost_micros: money.total() }, AbortSignal.timeout(CLOSE_MS)).then(({ ok }) => ok, () => false);
    if (!closed) why = `${why ?? ''} not closed`.trim();
  }
  write(outcome, why);
  return say(reply);
}
