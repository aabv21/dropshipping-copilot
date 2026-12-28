import type { Fetch } from '../../assistant/types.ts';

// A made-up Meta. It answers what the documentation says that the real one does, and nobody is asked anything.

export const KEY = 'a-made-up-key-of-meta-0001';

export interface MadeUpAd { id: string; name: string; gone?: boolean; days: { day: string; spend: string; chats?: number; clicks?: number }[] }
export interface MadeUpAccount { id: string; name: string; currency: string; timezone: string; status: number; ads: MadeUpAd[] }
export interface MadeUpMeta {
  scopes: string[]; isValid: boolean;
  /** In seconds, as Meta says it. 0 is never. */
  expires: number; dataExpires: number;
  accounts: MadeUpAccount[];
  /** How many go in each page. */
  page: number;
  /** What it answers instead, for the paths that contain a text. */
  fails: { path: string; status: number; error: Record<string, unknown> } | null;
}

export const lampAd = (days: MadeUpAd['days'], more: Partial<MadeUpAd> = {}): MadeUpAd => ({ id: '120000000000001', name: 'Lámpara de luna, anuncio 1', days, ...more });
export const madeUpMeta = (more: Partial<MadeUpMeta> = {}): MadeUpMeta => ({
  scopes: ['ads_read', 'public_profile'], isValid: true, expires: 0, dataExpires: 0, page: 2, fails: null,
  accounts: [{ id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', status: 1, ads: [] }], ...more,
});

const no = (status: number, error: Record<string, unknown>) => Response.json({ error: { message: 'Made up', type: 'OAuthException', ...error } }, { status });

/** `asked` keeps each address and the headers it came with. */
export function simulatedMeta(meta: MadeUpMeta, asked: { url: URL; headers: Headers; method: string }[] = []): Fetch {
  return (input, init) => {
    const url = new URL(input);
    const headers = new Headers(init.headers);
    asked.push({ url, headers, method: init.method ?? 'GET' });
    const path = url.pathname.replace(/^\/v[\d.]+/, '');
    const query = url.searchParams;
    const page = (rows: unknown[]) => {
      const from = Number(query.get('after') ?? 0);
      const to = from + meta.page;
      return Response.json({
        data: rows.slice(from, to),
        // The address of the next page has the key in it, and here it goes nowhere: nobody should follow it.
        ...(rows.length > 0 && { paging: { cursors: { before: String(from), after: String(to) }, ...(to < rows.length && { next: `https://elsewhere.example.com/?access_token=${KEY}` }) } }),
      });
    };
    const answer = () => {
      if (meta.fails !== null && path.includes(meta.fails.path)) return no(meta.fails.status, meta.fails.error);
      if (headers.get('authorization') !== `Bearer ${KEY}`) return no(400, { code: 190, message: `Invalid OAuth access token ${headers.get('authorization') ?? ''}` });
      if (path === '/debug_token') return Response.json({ data: { app_id: '1', type: 'SYSTEM_USER', is_valid: meta.isValid, scopes: meta.scopes, expires_at: meta.expires, data_access_expires_at: meta.dataExpires } });
      const said = ({ id, name, currency, timezone, status }: MadeUpAccount) => ({ account_id: id, id: `act_${id}`, name, currency, timezone_name: timezone, account_status: status });
      if (path === '/me/adaccounts') return page(meta.accounts.map(said));
      const [, id = '', what] = /^\/act_(\d+)(\/insights)?$/.exec(path) ?? [];
      const account = meta.accounts.find((one) => one.id === id);
      if (account === undefined) return no(400, { code: 100, error_subcode: 33 });
      if (what === undefined) return Response.json(said(account));
      const { since, until } = JSON.parse(query.get('time_range') ?? '{}') as { since: string; until: string };
      // What was deleted or archived comes only when it is asked for by its state.
      const isGone = (query.get('filtering') ?? '').includes('DELETED');
      return page(account.ads.filter(({ gone = false }) => gone === isGone).flatMap((ad) => ad.days.filter(({ day }) => day >= since && day <= until).map(({ day, spend, chats, clicks }) => ({
        ad_id: ad.id, ad_name: ad.name, spend, date_start: day, date_stop: day,
        actions: [
          ...(chats === undefined ? [] : [{ action_type: 'onsite_conversion.messaging_conversation_started_7d', value: String(chats) }, { action_type: 'onsite_conversion.total_messaging_connection', value: '999' }]),
          ...(clicks === undefined ? [] : [{ action_type: 'link_click', value: String(clicks) }]),
        ],
      }))));
    };
    return init.signal?.aborted === true ? Promise.reject(new Error('aborted')) : Promise.resolve(answer());
  };
}
