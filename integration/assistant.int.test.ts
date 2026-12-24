import { afterAll, beforeAll, expect, test } from 'vitest';

import { handle } from '../supabase/functions/_shared/assistant/handle.ts';
import { claudeSays, jevSays, type Said } from '../supabase/functions/_shared/assistant/__tests__/sample.ts';
import type { Reply } from '../supabase/functions/_shared/assistant/types.ts';
import { admin, local, removeInvited, signedIn } from './stack.ts';

beforeAll(async () => { await admin.rpc('manage_assistant', { p_enabled: true, p_cap_micros: 1_000_000_000 }).throwOnError(); });
afterAll(async () => {
  await admin.rpc('manage_assistant', { p_enabled: false }).throwOnError();
  await removeInvited();
});

const count = (answers: { data: string | null }[]) => Object.fromEntries([...new Set(answers.map(({ data }) => String(data)))].map((answer) => [answer, answers.filter(({ data }) => data === answer).length]));

test('a hundred messages, many at once: the day lets sixty through, and counts them', async () => {
  const { id, person } = await signedIn();
  // In four waves, and the limit falls inside the third: a small computer refuses a hundred connections at once, which says nothing of the limit.
  const answers: { data: string | null }[] = [];
  for (let wave = 0; wave < 4; wave += 1) answers.push(...await Promise.all(Array.from({ length: 25 }, () => admin.rpc('take_message', { p_user: id }).throwOnError())));
  expect(count(answers)).toEqual({ ok: 60, today: 40 });
  expect((await person.rpc('assistant_status').single().throwOnError()).data).toMatchObject({ is_on: true, used: 60, most: 100 });
});

test('two at once with money for one: one goes', async () => {
  const [ana, leo] = await Promise.all([signedIn(), signedIn()]);
  const { data } = await admin.rpc('manage_assistant').single().throwOnError();
  await admin.rpc('manage_assistant', { p_cap_micros: data.spent_micros + 10_000 }).throwOnError();
  try {
    expect(count(await Promise.all([ana, leo].map(({ id }) => admin.rpc('take_message', { p_user: id }).throwOnError())))).toEqual({ ok: 1, cap: 1 });
  } finally {
    await admin.rpc('manage_assistant', { p_cap_micros: 1_000_000_000 }).throwOnError();
  }
});

const APP = 'http://127.0.0.1:5273';
const SETTINGS = new Map(Object.entries({ APP_ORIGIN: APP, SUPABASE_URL: local.url, SUPABASE_ANON_KEY: local.anon, SUPABASE_SERVICE_ROLE_KEY: local.service, TYPESAFE_API_KEY: 'none', ANTHROPIC_API_KEY: 'none' }));
type Person = Awaited<ReturnType<typeof signedIn>>['person'];
const today = new Date().toISOString().slice(0, 10);

/** The server as it is, with the local database and both providers simulated. */
async function ask(person: Person, text: string, turns: Said[][], { product = null as string | null, topic = jevSays() } = {}) {
  const sent: string[] = [];
  const { data } = await person.auth.getSession();
  const request = new Request(local.url, { method: 'POST', headers: { origin: APP, authorization: `Bearer ${data.session?.access_token ?? ''}` }, body: JSON.stringify({ text, turns: [], place: '/', product, locale: 'es', today }) });
  const response = await handle(request, (name) => SETTINGS.get(name) ?? '', (url, init) => {
    if (new URL(url).hostname === '127.0.0.1') return fetch(url, init);
    sent.push(init.body as string);
    return Promise.resolve(url.includes('typesafe') ? topic : claudeSays(...(turns.shift() ?? [])));
  });
  return { reply: await response.json() as Reply, sent };
}
const lookUp = (question: string, product: string | null = null): Said => ({ type: 'use', name: 'look_up', input: { question, product } });
const say = (text: string): Said => ({ type: 'text', text });
const used = async (person: Person) => (await person.rpc('assistant_status').single().throwOnError()).data.used;

async function seller(name: string, amount: number) {
  const someone = await signedIn();
  const product = crypto.randomUUID();
  await someone.person.from('products').insert({ id: product, name }).throwOnError();
  await someone.person.rpc('add_entry', { p_id: crypto.randomUUID(), p_type: 'other_income', p_day: today, p_amount: amount, p_currency: 'COP', p_product: product }).throwOnError();
  return { ...someone, product };
}

test('the whole way: the figure comes from the accounts of who asks, and it counts as one message', async () => {
  const { person } = await seller('Cepillo', 45_231);
  const { reply, sent } = await ask(person, '¿Cuánto entró este mes?', [[lookUp('month')], [say('Entraron 45.231 pesos.')]]);
  expect(reply).toMatchObject({ kind: 'answer', text: 'Entraron 45.231 pesos.', facts: [{ fact: { key: 'month', cameIn: 45_231, expenses: 0 } }] });
  expect(sent.join()).toContain('«Cepillo»');
  expect(await used(person)).toBe(1);
  expect((await ask(person, 'Un poema', [], { topic: jevSays({ about: 0 }) })).reply).toEqual({ kind: 'refused' });
  expect(await used(person)).toBe(1);
});

test('two people at once: nobody sees the figures, the products or the names of the other', async () => {
  const [ana, leo] = await Promise.all([seller('Lámpara de Ana', 11_111), seller('Correa de Leo', 22_222)]);
  const [hers, theirs] = await Promise.all([
    ask(ana.person, '¿Cuánto entró?', [[lookUp('month'), lookUp('why')], [say('Entraron 11.111 pesos.')]], { product: leo.product }),
    ask(leo.person, '¿Cuánto entró?', [[lookUp('month')], [say('Entraron 11.111 pesos.')]], { product: ana.product }),
  ]);
  expect(hers.reply).toMatchObject({ text: 'Entraron 11.111 pesos.', facts: [{ fact: { cameIn: 11_111 } }] });
  // The same words are an invented number for the other.
  expect(theirs.reply).toMatchObject({ text: '', facts: [{ fact: { cameIn: 22_222 } }] });
  expect(hers.sent.join()).not.toMatch(/Leo|22222/);
  expect(theirs.sent.join('')).not.toMatch(/Lámpara de Ana/);
});

test('with no session of ours there is no answer', async () => {
  const request = new Request(local.url, { method: 'POST', headers: { origin: APP, authorization: `Bearer ${local.anon}` }, body: '{}' });
  expect((await handle(request, (name) => SETTINGS.get(name) ?? '', (url, init) => fetch(url, init))).status).toBe(401);
});
