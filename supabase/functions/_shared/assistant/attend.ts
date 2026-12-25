import { Failure, type Meter, meter } from './meter.ts';
import type { Keys } from './loop.ts';
import type { Fetch, Unavailable } from './types.ts';

// What every request to the assistant goes through, from the browser to the answer. It keeps nothing of what was sent: only how many there
// were, how each one ended and what it cost.

/** The database says how it ended with a little more time. */
const CLOSE_MS = 5_000;

export interface Tools {
  keys: Keys; fetch: Fetch; signal: AbortSignal; meter: Meter;
  /** The database as the person: with these, only their own rows can be read. */
  url: string; headers: Record<string, string>;
}
export interface Job<Asked, Done> {
  /** What the database counts it as: `take_message` and `close_message`, or `take_draft` and `close_draft`. */
  what: 'message' | 'draft';
  /** The most one can cost, the same as `private.assistant_reserve()`. */
  reserve: number;
  /** Someone is waiting. */
  patience: number;
  /** What was asked, or null if it isn't something the app sends. */
  read: (body: string) => Asked | null;
  work: (asked: Asked, tools: Tools) => Promise<Done | { kind: 'refused' }>;
}

export async function attend<Asked, Done extends { kind: string }>(request: Request, setting: (name: string) => string, fetch: Fetch, { what, reserve, patience, read, work }: Job<Asked, Done>): Promise<Response> {
  type Reply = Done | { kind: 'refused' } | Unavailable;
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
  /** The database, as the only one who counts. */
  const count = (name: string, body: object, signal: AbortSignal) => {
    const key = setting('SUPABASE_SERVICE_ROLE_KEY');
    return fetch(`${url}/rest/v1/rpc/${name}`, { method: 'POST', signal, headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  };

  const started = Date.now();
  const waiting = new AbortController();
  const timer = setTimeout(() => { waiting.abort(); }, patience);
  const { signal } = waiting;
  const money = meter(reserve);
  const write = (outcome: string, why?: string) => { console.log(JSON.stringify({ outcome, ...(why !== undefined && { why }), cost_micros: money.total(), ms: Date.now() - started })); };
  /** The person whose request has to be closed. */
  let taken: string | null = null;
  let reply: Reply = { kind: 'unavailable', why: 'failed' };
  let why: string | undefined;
  try {
    if (!authorization.startsWith('Bearer ')) return only(401);
    const user = await fetch(`${url}/auth/v1/user`, { signal, headers: asPerson });
    if (user.status >= 500) throw new Failure(`session ${String(user.status)}`);
    if (!user.ok) return only(401);
    const { id } = await user.json() as { id: string };
    const asked = read(await request.text());
    if (asked === null) return only(400);

    const keys = { jev: setting('TYPESAFE_API_KEY'), claude: setting('ANTHROPIC_API_KEY') };
    if (keys.jev === '' || keys.claude === '') return say({ kind: 'unavailable', why: 'off' });
    const take = await count(`take_${what}`, { p_user: id }, signal);
    const answer = take.ok ? await take.json() as unknown : `count ${String(take.status)}`;
    if (answer === 'off' || answer === 'cap' || answer === 'month' || answer === 'today') return say({ kind: 'unavailable', why: answer });
    if (answer !== 'ok') throw new Failure(String(answer));
    taken = id;
    reply = await work(asked, { keys, fetch, signal, meter: money, url, headers: asPerson });
  } catch (error) {
    // Only our own words: any other error could carry a piece of what was sent.
    why = error instanceof Failure ? error.message : 'error';
  } finally {
    clearTimeout(timer);
  }

  const outcome = reply.kind === 'refused' ? 'refused' : reply.kind === 'unavailable' ? 'failed' : 'answered';
  if (taken !== null) {
    // If this fails, it stays counted as if it had cost the most: never less than it did.
    const closed = await count(`close_${what}`, { p_user: taken, p_outcome: outcome, p_cost_micros: money.total() }, AbortSignal.timeout(CLOSE_MS)).then(({ ok }) => ok, () => false);
    if (!closed) why = `${why ?? ''} not closed`.trim();
  }
  write(outcome, why);
  return say(reply);
}
