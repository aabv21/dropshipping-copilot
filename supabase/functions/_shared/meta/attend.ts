import { Failure } from '../assistant/meter.ts';
import type { Fetch } from '../assistant/types.ts';
import { asServer, bodyWithin, isSecret, signedInAs, toApp } from '../door.ts';
import { type Account, graph, MetaNo, type Why } from './graph.ts';

// From the request to the numbers in the database. Two may ask: a person from the app, and the schedule, for whoever is due.

/** Someone is waiting. */
const PATIENCE_MS = 25_000;
const MOST_BYTES = 2_000;
/** How many people each call of the schedule reads. */
const AT_ONCE = 10;
/** A little more than what `meta_turn` asks for between two questions. */
const TURN_MS = 1_100;

export type MetaAsk = { do: 'key'; key: string } | { do: 'accounts' } | { do: 'account'; id: string } | { do: 'read' };
export type MetaReply = { kind: 'accounts'; accounts: Account[] } | { kind: 'read' } | { kind: 'no'; why: Why; extra?: string[] };
interface Stored { key: string; account: string | null; currency: 'COP' | 'USD'; from_day: string; until_day: string }

function asked(text: string): MetaAsk | null {
  let body: unknown;
  try { body = JSON.parse(text); } catch { return null; }
  if (typeof body !== 'object' || body === null) return null;
  const { do: what, key, id } = body as Record<string, unknown>;
  if (what === 'accounts' || what === 'read') return { do: what };
  if (what === 'key') return typeof key === 'string' ? { do: what, key: key.trim() } : null;
  return what === 'account' && typeof id === 'string' && /^\d{1,20}$/.test(id) ? { do: what, id } : null;
}

export async function handleMeta(request: Request, setting: (name: string) => string, fetch: Fetch): Promise<Response> {
  const server = asServer(setting, fetch);
  const ask = async (name: string, body: object, signal: AbortSignal): Promise<unknown> => {
    const answer = await server(name, body, signal);
    if (!answer.ok) throw new Failure(`${name} ${String(answer.status)}`);
    const text = await answer.text();
    return text === '' ? null : JSON.parse(text);
  };
  /** Only how it ended: never whose it is, the key, or an amount. */
  const log = (outcome: string) => { console.log(JSON.stringify({ outcome })); };
  const whyOf = (error: unknown): MetaNo => {
    const no = error instanceof MetaNo ? error : new MetaNo('failed');
    log(no.why === 'failed' ? 'failed' : `no:${no.why}`);
    return no;
  };

  async function stored(user: string, signal: AbortSignal): Promise<Stored> {
    const [row] = await ask('meta_key', { p_user: user }, signal) as Stored[];
    if (row === undefined) throw new MetaNo('bad_key');
    return row;
  }

  async function read(user: string, signal: AbortSignal): Promise<void> {
    const at = new Date().toISOString();
    const { key, account, currency, from_day: from, until_day: until } = await stored(user, signal);
    if (account === null) throw new MetaNo('no_accounts');
    const meta = graph(key, fetch, signal);
    const [{ isWell }, ads] = await Promise.all([meta.account(account), meta.adDays(account, currency, from, until)]).catch(async (error: unknown) => {
      if (error instanceof MetaNo && (error.why === 'bad_key' || error.why === 'cannot_read')) await ask('stop_meta', { p_user: user }, signal);
      throw error;
    });
    await ask('take_meta', { p_user: user, p_account: account, p_at: at, p_trouble: !isWell, p_ads: ads }, signal);
  }

  async function work(user: string, body: MetaAsk, signal: AbortSignal): Promise<MetaReply> {
    const turn = () => ask('meta_turn', { p_user: user, p_what: body.do === 'read' ? 'read' : 'key' }, signal);
    let may = await turn();
    if (may === 'wait' && body.do !== 'read') {
      await new Promise((resolve) => { setTimeout(resolve, TURN_MS); });
      may = await turn();
    }
    if (may === 'premium' || may === 'wait') throw new MetaNo(may);

    if (body.do === 'key') {
      if (!/^[!-~]{20,500}$/.test(body.key)) throw new MetaNo('bad_key');
      const meta = graph(body.key, fetch, signal);
      const { endsOn } = await meta.check();
      const accounts = await meta.accounts();
      if (accounts.length === 0) throw new MetaNo('no_accounts');
      await ask('save_meta_key', { p_user: user, p_key: body.key, p_ends_on: endsOn }, signal);
      return { kind: 'accounts', accounts };
    }
    if (body.do === 'accounts') return { kind: 'accounts', accounts: await graph((await stored(user, signal)).key, fetch, signal).accounts() };
    if (body.do === 'account') {
      const { id, name, currency, timezone } = await graph((await stored(user, signal)).key, fetch, signal).account(body.id)
        .catch((error: unknown) => { throw error instanceof MetaNo && error.why === 'cannot_read' ? new MetaNo('no_accounts') : error; });
      // The accounts of the app are in pesos, and only for dollars there is an official rate.
      if (currency !== 'COP' && currency !== 'USD') throw new MetaNo('currency');
      await ask('choose_meta', { p_user: user, p_account: id, p_name: name, p_currency: currency, p_timezone: timezone }, signal);
    }
    await read(user, signal);
    return { kind: 'read' };
  }

  if (request.headers.has('x-meta-secret')) {
    if (!isSecret(request.headers.get('x-meta-secret'), setting('META_SECRET'))) return new Response(null, { status: 401 });
    try {
      const due = await ask('due_meta', { p_most: AT_ONCE }, AbortSignal.timeout(PATIENCE_MS)) as string[];
      const done = await Promise.all(due.map((user) => read(user, AbortSignal.timeout(PATIENCE_MS)).then(() => { log('read'); return true; }, (error: unknown) => { whyOf(error); return false; })));
      return Response.json({ read: done.filter(Boolean).length, failed: done.filter((isDone) => !isDone).length });
    } catch (error) {
      whyOf(error);
      return new Response(null, { status: 502 });
    }
  }

  const headers = toApp(request, setting('APP_ORIGIN'));
  if (headers instanceof Response) return headers;
  const only = (status: number) => new Response(null, { status, headers });
  const say = (reply: MetaReply) => Response.json(reply, { headers });
  try {
    const signal = AbortSignal.timeout(PATIENCE_MS);
    const user = await signedInAs(request, setting, fetch, signal);
    if (user === null) return only(401);
    const body = asked((await bodyWithin(request, MOST_BYTES))?.toString('utf8') ?? '');
    if (body === null) return only(400);
    const reply = await work(user, body, signal);
    log(reply.kind);
    return say(reply);
  } catch (error) {
    const { why, extra } = whyOf(error);
    return say({ kind: 'no', why, ...(extra.length > 0 && { extra }) });
  }
}
