import type { Fetch } from '../assistant/types.ts';
import { moveDay } from '../days.ts';
import { bodyWithin } from '../door.ts';
import { lineOfText } from '../shop/order.ts';

// What is asked of Meta, and how its answer is read. It only ever reads.

/** The newest on 2026-12-25. Meta keeps each one for about two years, and then refuses it (code 2635). */
const ADDRESS = 'https://graph.facebook.com/v27.0/';
/** All that a key may be able to do. With anything else in it, whoever got hold of it could do more than look. */
const MAY = ['ads_read', 'read_insights', 'public_profile', 'email'];
const DAYS_AT_ONCE = 30;
const ROWS = 500;
const MOST_PAGES = 10;
const MOST_BYTES = 10_000_000;
const MOST_AMOUNT = 1_000_000_000_000;
/** The ads don't run: disabled, unpaid, under review, or closed. */
const STOPPED = [2, 3, 7, 100, 101];
const CHATS = 'onsite_conversion.messaging_conversation_started_7d';
const CLICKS = 'link_click';

/** `more`: the key can do more than read, and `extra` says what. `proof`: their app asks for a signature that needs its secret. */
export type Why = 'premium' | 'wait' | 'bad_key' | 'more' | 'cannot_read' | 'no_accounts' | 'currency' | 'proof' | 'busy' | 'too_much' | 'failed';
/** It says why in our own words. What Meta wrote could have the key in it. */
export class MetaNo extends Error {
  readonly why: Why;
  readonly extra: string[];
  constructor(why: Why, extra: string[] = []) {
    super(why);
    this.why = why;
    this.extra = extra;
  }
}

export interface Account { id: string; name: string; currency: string; timezone: string; isWell: boolean }
/** In minor units of the account. */
export interface AdDay { day: string; amount: number; chats: number; clicks: number }
export interface AdDays { id: string; name: string; days: AdDay[] }

type Row = Record<string, unknown>;
const isObject = (value: unknown): value is Row => typeof value === 'object' && value !== null && !Array.isArray(value);
const digits = (value: unknown) => (typeof value === 'string' && /^\d{1,20}$/.test(value) ? value : null);
/** Without this a day that isn't understood would be missing, and a missing day looks like one with no ads. */
function sure<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new MetaNo('failed');
  return value;
}

function whyNot(status: number, error: unknown): Why {
  const { code, error_subcode: subcode, message } = isObject(error) ? error : {};
  if (code === 190 || code === 102) return 'bad_key';
  if (code === 10 || (code === 100 && subcode === 33) || (typeof code === 'number' && code >= 200 && code < 300)) return 'cannot_read';
  if (status === 429 || (typeof code === 'number' && ([4, 17, 32, 613].includes(code) || (code >= 80_000 && code <= 80_014)))) return 'busy';
  if (code === 100 && subcode === 1_487_534) return 'too_much';
  if (code === 100 && typeof message === 'string' && message.includes('appsecret_proof')) return 'proof';
  return 'failed';
}

function accountOf(row: Row): Account {
  const id = sure(digits(row['account_id']));
  const [currency, timezone] = [lineOfText(row['currency'], 3), lineOfText(row['timezone_name'], 64)];
  return { id, name: lineOfText(row['name'], 200) || id, currency: sure(currency || null), timezone: sure(timezone || null), isWell: !STOPPED.includes(Number(row['account_status'])) };
}

/** Meta writes it as `12345.67`. Pesos have no cents. */
function amountOf(spend: unknown, currency: 'COP' | 'USD'): number | null {
  const [whole = '', cents = '0', ...rest] = typeof spend === 'string' ? spend.split('.') : [];
  if (!/^\d{1,13}$/.test(whole) || !/^\d{1,6}$/.test(cents) || rest.length > 0) return null;
  const amount = Math.round(Number(spend) * (currency === 'USD' ? 100 : 1));
  return amount <= MOST_AMOUNT ? amount : null;
}

function countOf(actions: unknown, kind: string): number | null {
  const found: unknown = Array.isArray(actions) ? actions.find((one) => isObject(one) && one['action_type'] === kind) : undefined;
  if (!isObject(found)) return 0;
  return /^\d{1,9}$/.test(String(found['value'])) ? Number(found['value']) : null;
}

function dayOf(row: Row): string | null {
  const day = row['date_start'];
  return typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && day === row['date_stop'] && !Number.isNaN(Date.parse(day)) && moveDay(day, 0) === day ? day : null;
}

export function graph(key: string, fetch: Fetch, signal: AbortSignal) {
  async function ask(path: string, query: Record<string, string>): Promise<Row> {
    try {
      const answer = await fetch(`${ADDRESS}${path}?${new URLSearchParams(query).toString()}`, { signal, redirect: 'error', headers: { authorization: `Bearer ${key}` } });
      const bytes = await bodyWithin(answer, MOST_BYTES);
      if (bytes === null) throw new MetaNo('too_much');
      let body: unknown = null;
      try { body = JSON.parse(bytes.toString('utf8')); } catch { /* It isn't Meta who answers, but something on the way. */ }
      if (!answer.ok) throw new MetaNo(whyNot(answer.status, isObject(body) ? body['error'] : null));
      return sure(isObject(body) ? body : null);
    } catch (error) {
      // Any other error could have the address in it.
      throw error instanceof MetaNo ? error : new MetaNo('failed');
    }
  }

  /** Every row. The address that Meta gives for the next page has the key in it and could go anywhere, so it is only a sign that there is one. */
  async function all(path: string, query: Record<string, string>): Promise<Row[]> {
    const rows: Row[] = [];
    let after = '';
    for (let page = 0; page < MOST_PAGES; page += 1) {
      const { data, paging } = await ask(path, { ...query, ...(after !== '' && { after }) });
      if (!Array.isArray(data) || !data.every(isObject)) throw new MetaNo('failed');
      rows.push(...data);
      if (!isObject(paging) || paging['next'] === undefined) return rows;
      const cursors = paging['cursors'];
      after = sure(isObject(cursors) && typeof cursors['after'] === 'string' ? cursors['after'] : null);
    }
    throw new MetaNo('too_much');
  }

  const ACCOUNT = { fields: 'account_id,name,currency,timezone_name,account_status' };
  return {
    /** Refuses a key that can't read, or that can do anything else. */
    async check(): Promise<{ endsOn: string | null }> {
      // It is the only question that has the key in its address, because Meta has no other way to ask it.
      const { data } = await ask('debug_token', { input_token: key });
      const { is_valid: isValid, scopes, ...said } = sure(isObject(data) ? data : null);
      if (isValid !== true) throw new MetaNo('bad_key');
      const can = sure(Array.isArray(scopes) && scopes.every((one) => typeof one === 'string') ? scopes : null);
      const extra = can.filter((one) => !MAY.includes(one));
      if (extra.length > 0) throw new MetaNo('more', extra.slice(0, 20).map((one) => lineOfText(one, 60)));
      if (!can.includes('ads_read')) throw new MetaNo('cannot_read');
      const ends = [said['expires_at'], said['data_access_expires_at']].filter((at): at is number => typeof at === 'number' && at > 0 && at < 1e11);
      return { endsOn: ends.length === 0 ? null : new Date(Math.min(...ends) * 1000).toISOString().slice(0, 10) };
    },
    async accounts(): Promise<Account[]> { return (await all('me/adaccounts', { ...ACCOUNT, limit: '100' })).map(accountOf); },
    async account(id: string): Promise<Account> { return accountOf(await ask(`act_${id}`, ACCOUNT)); },
    /** What each ad spent on each day, both included. */
    async adDays(account: string, currency: 'COP' | 'USD', from: string, until: string): Promise<AdDays[]> {
      const parts: { since: string; until: string }[] = [];
      for (let since = from; since <= until; since = moveDay(since, DAYS_AT_ONCE)) {
        const last = moveDay(since, DAYS_AT_ONCE - 1);
        parts.push({ since, until: last < until ? last : until });
      }
      // What was deleted or archived spent money too, and comes only when it is asked for.
      const gone = { filtering: JSON.stringify([{ field: 'ad.effective_status', operator: 'IN', value: ['DELETED', 'ARCHIVED'] }]) };
      const read = await Promise.all(parts.flatMap((range) => [{}, gone].map((which) => all(`act_${account}/insights`, {
        level: 'ad', time_increment: '1', time_range: JSON.stringify(range), fields: 'ad_id,ad_name,spend,actions', use_unified_attribution_setting: 'true', limit: String(ROWS), ...which,
      }))));
      const found = new Map<string, { name: string; days: Map<string, AdDay> }>();
      for (const row of read.flat()) {
        const [id, day] = [sure(digits(row['ad_id'])), sure(dayOf(row))];
        const ad = found.get(id) ?? { name: lineOfText(row['ad_name'], 200) || id, days: new Map<string, AdDay>() };
        ad.days.set(day, { day, amount: sure(amountOf(row['spend'], currency)), chats: sure(countOf(row['actions'], CHATS)), clicks: sure(countOf(row['actions'], CLICKS)) });
        found.set(id, ad);
      }
      return [...found].map(([id, { name, days }]) => ({ id, name, days: [...days.values()] }));
    },
  };
}
