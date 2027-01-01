import { afterAll, expect, test, vi } from 'vitest';

import { moveDay } from '../supabase/functions/_shared/days.ts';
import { KEY, lampAd, madeUpMeta, simulatedMeta } from '../supabase/functions/_shared/meta/__tests__/simulated.ts';
import { handleMeta } from '../supabase/functions/_shared/meta/attend.ts';
import { admin, local, removeInvited, signedIn } from './stack.ts';

afterAll(removeInvited);

const APP = 'http://127.0.0.1:5273';
const SETTINGS = new Map([['APP_ORIGIN', APP], ['SUPABASE_URL', local.url], ['SUPABASE_ANON_KEY', local.anon], ['SUPABASE_SERVICE_ROLE_KEY', local.service], ['META_SECRET', 'a-made-up-secret']]);
const TODAY = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
const BEFORE = moveDay(TODAY, -2);

test('from the key to the accounts, with each day in them once however many times it is read', async () => {
  const said = vi.spyOn(console, 'log').mockImplementation(() => undefined);
  const { person, id } = await signedIn();
  await admin.from('entitlements').upsert({ user_id: id, granted: true, granted_note: 'test' }).throwOnError();
  const lamp = crypto.randomUUID();
  await person.from('products').insert({ id: lamp, name: 'Lámpara de luna' }).throwOnError();
  const begun = { id: crypto.randomUUID(), product_id: lamp, loss_limit: 100_000, daily: 20_000, started_on: moveDay(TODAY, -3), verdict: 'test', snapshot: {} };
  await person.from('campaigns').insert({ id: begun.id, product_id: lamp, channel: 'whatsapp' }).throwOnError();
  await person.from('ads').insert({ campaign_id: begun.id, number: 1, angle: 'problem', text: 'Texto', title: 'Título', proposed: 'Texto' }).throwOnError();
  await person.from('product_tests').insert(begun).throwOnError();

  const ad = lampAd([{ day: BEFORE, spend: '12000', chats: 6 }, { day: TODAY, spend: '3000', chats: 1 }]);
  const talk = simulatedMeta(madeUpMeta({ accounts: [{ id: '1111', name: 'Mi tienda', currency: 'COP', timezone: 'America/Bogota', status: 1, ads: [ad] }] }));
  const { data: { session } } = await person.auth.getSession();
  const send = async (body: unknown) => {
    const request = new Request(`${local.url}/functions/v1/meta`, { method: 'POST', headers: { origin: APP, authorization: `Bearer ${session?.access_token ?? ''}` }, body: JSON.stringify(body) });
    return (await handleMeta(request, (name) => SETTINGS.get(name) ?? '', (url, init) => (url.startsWith(local.url) ? fetch(url, init) : talk(url, init)))).json() as unknown;
  };
  expect(await send({ do: 'key', key: KEY })).toMatchObject({ kind: 'accounts', accounts: [{ id: '1111' }] });
  expect(await send({ do: 'account', id: '1111' })).toEqual({ kind: 'read' });
  expect(await send({ do: 'read' })).toEqual({ kind: 'no', why: 'wait' });

  // Several readings that end at the same time, in any order.
  const ads = [{ id: ad.id, name: ad.name, days: [{ day: BEFORE, amount: 12_000, chats: 6, clicks: 0 }, { day: TODAY, amount: 3000, chats: 1, clicks: 0 }] }];
  await Promise.all(Array.from({ length: 6 }, (_, index) => admin.rpc('take_meta', { p_user: id, p_account: '1111', p_at: new Date(Date.now() + index).toISOString(), p_trouble: false, p_ads: ads }).throwOnError()));

  expect((await person.from('ledger_entries').select('day, amount_minor, currency, product_id, note').throwOnError()).data).toEqual([{ day: BEFORE, amount_minor: 12_000, currency: 'COP', product_id: lamp, note: 'Meta' }]);
  expect((await person.rpc('meta_pending').gt('main_minor', 0).throwOnError()).data).toEqual([{ product_id: lamp, day: TODAY, main_minor: 3000 }]);
  expect((await person.from('ads').select('spent_minor, contacts, counted_on').throwOnError()).data).toEqual([{ spent_minor: 15_000, contacts: 7, counted_on: TODAY }]);
  // The key is nowhere that the person, or whoever has their session, can reach.
  expect(JSON.stringify((await person.rpc('export_my_data').throwOnError()).data)).not.toContain(KEY);
  expect(JSON.stringify(said.mock.calls)).not.toContain(KEY);
  said.mockRestore();
});
