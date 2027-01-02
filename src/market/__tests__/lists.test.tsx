import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';
import { checkRow, fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Two products in the radar, one of them put aside, and the list of last week. */
function weekly() {
  const server = fakeServer(profile);
  server.products.push({ id: 'moon', name: 'Lámpara de luna' }, { id: 'belt', name: 'Corrector de postura' });
  server.checks.push(checkRow({ product_id: 'moon', name_there: 'Moon lamp' }), checkRow({ product_id: 'belt', name_there: 'Posture corrector', dismissed_on: '2026-12-20', dismissed_why: 'many' }));
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-16', names: ['Termo digital', 'lampara de luna'] });
  return server;
}
const sheet = async (name: string) => within(await screen.findByRole('dialog', { name }));
const paste = async (text: string) => {
  const panel = await sheet('Pegar una lista');
  await userEvent.clear(panel.getByRole('textbox'));
  await userEvent.click(panel.getByRole('textbox'));
  await userEvent.paste(text);
  return panel;
};
const rows = async (name: string) => (await card(name)).getAllByRole('listitem').map((item) => plain(item.textContent));

test('with nothing in the radar, a list that was copied is pasted and its names are there to check', async () => {
  const server = fakeServer(profile);
  const router = open('/radar');
  await userEvent.click(await screen.findByRole('link', { name: 'Pegar una lista' }));
  const panel = await paste('1. Termo digital\n2. Rodillo quitapelos\n$ 79.900');
  expect(panel.getByText('2 nombres')).toBeVisible();
  // Nothing is taken for granted: a list of another page would be compared with the wrong one.
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Elige de qué página es.');
  expect(panel.getByLabelText('¿De qué página es?')).toHaveFocus();
  await userEvent.selectOptions(panel.getByLabelText('¿De qué página es?'), 'Mercado Libre');
  expect(panel.getByText(/Guardamos las últimas 26 de cada página/)).toBeVisible();
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));

  const list = await card('Mercado Libre');
  expect(list.text()).toContain('Lista del 23 dic');
  expect(list.text()).toContain('Es la primera de esta página. Pega otra en unos días y te decimos qué es nuevo.');
  expect(list.text()).not.toContain('nuevos');
  expect(await rows('Mercado Libre')).toEqual(['Termo digitalRevisarlo', 'Rodillo quitapelosRevisarlo']);
  expect(server.ideas).toEqual([{ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital', 'Rodillo quitapelos'] }]);
  expect(router.state.location.search).toBe('?list=ideas');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Ideas (2)' })).toHaveAttribute('aria-current', 'page');

  await userEvent.click(screen.getByRole('link', { name: 'Tus productos (0)' }));
  expect(await screen.findByRole('heading', { name: '¿Qué te gustaría vender?' })).toBeVisible();
});

test('it says what is new since the list before, what is already in the radar, and since when the rest is there', async () => {
  const server = weekly();
  server.ideas.push(
    { page: 'mercadolibre', day: '2026-12-09', names: ['Termo digital'] },
    { page: 'mercadolibre', day: '2026-12-23', names: ['Rodillo quitapelos', 'Termo digital', 'LÁMPARA DE LUNA', 'Corrector de postura'] },
  );
  open('/radar?list=ideas');
  const list = await card('Mercado Libre');
  expect(list.text()).toContain('2 son nuevos desde el 16 dic. 2 de la lista ya están en tu radar.');
  expect(list.getAllByRole('listitem').slice(0, 2).map((item) => plain(item.textContent))).toEqual(['Rodillo quitapelosRevisarlo', 'Corrector de posturaLo descartasteVerlo']);
  await userEvent.click(list.getByText('Ver los otros 2'));
  expect(list.getAllByRole('listitem').slice(2).map((item) => plain(item.textContent))).toEqual(['Termo digitalDesde el 9 dicRevisarlo', 'LÁMPARA DE LUNADesde el 16 dicVerlo']);
  expect(list.getByRole('link', { name: 'Verlo: LÁMPARA DE LUNA' })).toHaveAttribute('href', '/radar/moon');
  expect(screen.getByRole('link', { name: 'Ideas (2)' })).toBeVisible();
});

test('a list with nothing new says so, and an old one says how old it is', async () => {
  const server = weekly();
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-09', names: ['lámpara de luna', 'Termo digital', 'Velas'] }, { page: 'other', day: '2026-12-08', names: ['Termo digital'] });
  open('/radar?list=ideas');
  const list = await card('Mercado Libre');
  expect(list.text()).toContain('Nada nuevo desde el 9 dic.');
  expect(list.text()).not.toContain('Tiene');
  expect((await card('Otra página')).text()).toMatch(/^Otra páginaLista del 8 dicTiene 15 días\. Pega la de ahora para ver qué cambió\./);
  expect(screen.getAllByRole('heading', { level: 2 }).slice(0, 2).map((title) => title.textContent)).toEqual(['Mercado Libre', 'Otra página']);
});

test('a name from here starts a check with it written, and from then on it is in the radar', async () => {
  const server = weekly();
  const router = open('/radar?list=ideas');
  await userEvent.click(await screen.findByRole('link', { name: 'Revisarlo: Termo digital' }));
  const panel = await sheet('Revisar un producto');
  expect(panel.getByLabelText('Nombre del producto')).toHaveValue('Termo digital');
  await userEvent.type(panel.getByLabelText('Cómo se llama en inglés'), 'Smart bottle');
  await userEvent.selectOptions(panel.getByLabelText('Tipo de producto'), 'Hogar');
  await userEvent.click(panel.getByRole('button', { name: 'Empezar la revisión' }));
  expect(await screen.findByRole('heading', { level: 1, name: 'Termo digital' })).toBeVisible();
  const added = server.products.find(({ name }) => name === 'Termo digital');
  expect(server.checks.find(({ product_id }) => product_id === added?.id)).toMatchObject({ name_there: 'Smart bottle', niche: 'home', origin: 'US' });

  await router.navigate('/radar?list=ideas');
  expect(await screen.findByRole('link', { name: 'Verlo: Termo digital' })).toHaveAttribute('href', `/radar/${added?.id ?? ''}`);
});

test('a name from abroad goes where the name abroad does, with a way to translate it', async () => {
  const server = weekly();
  server.ideas.push({ page: 'tiktok', day: '2026-12-23', names: ['Pet hair roller', 'moon LAMP'] });
  open('/radar?list=ideas');
  const list = await card('TikTok');
  expect(list.getByRole('link', { name: 'Verlo: moon LAMP' })).toHaveAttribute('href', '/radar/moon');
  await userEvent.click(list.getByRole('link', { name: 'Revisarlo: Pet hair roller' }));
  const panel = await sheet('Revisar un producto');
  expect(panel.getByLabelText('Nombre del producto')).toHaveValue('');
  expect(panel.getByLabelText('Cómo se llama en inglés')).toHaveValue('Pet hair roller');
  const translate = new URL(panel.getByRole('link', { name: 'Traducirlo' }).getAttribute('href') ?? '');
  expect(Object.fromEntries(translate.searchParams)).toMatchObject({ sl: 'en', tl: 'es', text: 'Pet hair roller' });
  await userEvent.type(panel.getByLabelText('Nombre del producto'), 'Rodillo');
  expect(new URL(panel.getByRole('link', { name: 'Traducirlo' }).getAttribute('href') ?? '').searchParams.get('tl')).toBe('en');
});

test('closing the panel goes back to the ideas', async () => {
  weekly();
  const router = open('/radar?list=ideas&open=new&idea=Termo%20digital&page=mercadolibre');
  await userEvent.click((await sheet('Revisar un producto')).getByRole('button', { name: 'Cerrar' }));
  await waitFor(() => { expect(router.state.location.search).toBe('?list=ideas'); });
});

test('pasting again on the same day opens the one of today, to add or correct. What is being written is never replaced', async () => {
  const server = weekly();
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital', 'Velas'] });
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await sheet('Pegar una lista');
  await waitFor(() => { expect(panel.getByRole('textbox')).toHaveValue('Termo digital\nVelas'); });
  expect(panel.getByText('Ya pegaste una hoy de esta página. Agrega lo que falta o corrígela.')).toBeVisible();
  await userEvent.selectOptions(panel.getByLabelText('¿De qué página es?'), 'TikTok');
  expect(panel.getByRole('textbox')).toHaveValue('');
  await userEvent.type(panel.getByRole('textbox'), 'Moon lamp');
  expect(panel.queryByText(/Ya pegaste una hoy/)).not.toBeInTheDocument();
  await userEvent.selectOptions(panel.getByLabelText('¿De qué página es?'), 'Mercado Libre');
  expect(panel.getByRole('textbox')).toHaveValue('Moon lamp');
  // It isn't the one of today, so it would take its place.
  expect(panel.getByText('Ya pegaste una hoy de esta página, con 2 nombres. Si guardas, esta toma su lugar.')).toBeVisible();
  await userEvent.selectOptions(panel.getByLabelText('¿De qué página es?'), 'Otra página');
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await card('Otra página');
  expect(server.ideas.at(-1)).toEqual({ page: 'other', day: '2026-12-23', names: ['Moon lamp'] });
  expect(server.ideas).toHaveLength(3);
});

test('what cannot be a list is said beside it, and nothing is saved', async () => {
  const server = weekly();
  open('/radar?list=ideas&open=paste');
  const panel = await paste('$ 79.900\n1º');
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Pega la lista: no encontramos ningún nombre.');
  expect(panel.getByRole('textbox')).toHaveFocus();

  await paste(Array.from({ length: 201 }, (_, n) => `Producto ${String(n)}`).join('\n'));
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('Son 201 nombres y caben 200. Deja los que más te interesen.');

  await paste('Termo');
  await userEvent.selectOptions(panel.getByLabelText('¿De qué página es?'), 'Mercado Libre');
  server.online = false;
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent(/no sabemos si se guardó/);
  expect(panel.getByRole('textbox')).toHaveValue('Termo');
  expect(server.ideas).toHaveLength(1);
});

test('a list goes away when the person says so, and the one before is the last again', async () => {
  const server = weekly();
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-23', names: ['Velas'] });
  open('/radar?list=ideas');
  await userEvent.click(await screen.findByRole('button', { name: 'Borrar la lista: Mercado Libre' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Sí, borrarla' }));
  await waitFor(() => { expect(screen.getByText(/Lista del 16 dic/)).toBeVisible(); });
  // Its button went away with it, and the focus has to be somewhere.
  expect(screen.getByRole('region', { name: 'Ideas' })).toHaveFocus();
  expect(server.ideas).toEqual([{ page: 'mercadolibre', day: '2026-12-16', names: ['Termo digital', 'lampara de luna'] }]);
  await userEvent.click(screen.getByRole('button', { name: 'Borrar la lista: Mercado Libre' }));
  await userEvent.click(await screen.findByRole('button', { name: 'Sí, borrarla' }));
  expect(await screen.findByText('Todavía no has pegado ninguna lista.')).toBeVisible();
  expect(screen.getByRole('region', { name: 'Ideas' })).toHaveFocus();
});

test('the first product of someone can come from a list', async () => {
  const server = fakeServer(profile);
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital'] });
  open('/radar?list=ideas');
  await userEvent.click(await screen.findByRole('link', { name: 'Revisarlo: Termo digital' }));
  expect((await sheet('Revisar un producto')).getByLabelText('Nombre del producto')).toHaveValue('Termo digital');
});

test('what was pasted is compared at once, without waiting to read it all again', async () => {
  const server = weekly();
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await paste('Termo digital\nVelas');
  server.readsHang = true;
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await waitFor(async () => { expect((await card('Mercado Libre')).text()).toContain('1 es nuevo desde el 16 dic.'); });
});

test('a list that another device pasted today is not replaced without saying so', async () => {
  const server = weekly();
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await paste('Velas');
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital', 'Gafas'] });
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent('No se guardó, porque ya había una de hoy. Si guardas otra vez, esta toma su lugar.');
  expect(panel.getByText(/con 2 nombres/)).toBeVisible();
  expect(server.ideas.at(-1)?.names).toEqual(['Termo digital', 'Gafas']);
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await waitFor(() => { expect(server.ideas.at(-1)?.names).toEqual(['Velas']); });
});

test('pressing again after losing the answer is not an error', async () => {
  const server = weekly();
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await paste('Velas');
  server.loseAnswer = true;
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  expect(await panel.findByRole('alert')).toHaveTextContent(/no sabemos si se guardó/);
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(server.ideas).toHaveLength(2);
});

test('a list that was opened before midnight is still that of its day', async () => {
  const server = weekly();
  server.ideas.push({ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital'] });
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await paste('Termo digital\nVelas');
  vi.setSystemTime(new Date('2026-12-24T12:00:00-05:00'));
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await waitFor(() => { expect(server.ideas.at(-1)).toEqual({ page: 'mercadolibre', day: '2026-12-23', names: ['Termo digital', 'Velas'] }); });
  expect(server.ideas).toHaveLength(2);
});

test('a save that answers late does not close what was opened after it', async () => {
  weekly();
  open('/radar?list=ideas&open=paste&page=mercadolibre');
  const panel = await paste('Termo digital\nVelas');
  const answer = Promise.withResolvers<undefined>();
  const server = globalThis.fetch;
  vi.stubGlobal('fetch', async (...asked: Parameters<typeof fetch>) => {
    if (asked[1]?.method === 'POST') await answer.promise;
    return server(...asked);
  });
  await userEvent.click(panel.getByRole('button', { name: 'Ver qué es nuevo' }));
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await userEvent.click(await screen.findByRole('link', { name: 'Revisarlo: Termo digital' }));
  await userEvent.type((await sheet('Revisar un producto')).getByLabelText('Cómo se llama en inglés'), 'Smart bottle');
  answer.resolve(undefined);
  expect(await screen.findByText(/1 es nuevo desde el 16 dic/)).toBeVisible();
  expect((await sheet('Revisar un producto')).getByLabelText('Cómo se llama en inglés')).toHaveValue('Smart bottle');
});
