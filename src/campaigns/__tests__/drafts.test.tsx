import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import type { DraftReply } from '../../../supabase/functions/_shared/assistant/types.ts';
import { adRow, campaignRow, withLamp } from '../../test/lamp.ts';
import { arrive, card, open, plain } from '../../test/screen.tsx';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const MOON = { text: 'A la hora de dormir, una luna de luz suave en la mesa de noche.', title: 'Una luna en la mesa de noche' };
const TOUCH = { text: 'Un toque y es blanca. Otro toque y es naranja.', title: 'Tócala y cambia de color' };
const TWO: DraftReply = { kind: 'drafts', ads: [MOON, TOUCH, null] };
const OFFER = 'Que los escriba el asistente';

/** The lamp with its answers, its own first ad, and the assistant on. */
function writing(reply: DraftReply = TWO, status: object = {}) {
  const server = withLamp();
  server.campaigns = [campaignRow({ ads: [adRow()] })];
  Object.assign(server.assistant, { is_on: true, ...status });
  server.write = vi.fn(() => reply);
  return server;
}
const kept = (server: ReturnType<typeof withLamp>) => server.campaigns[0]?.ads.map(({ number, text, written_by }) => [number, text, written_by]).sort();
const MINE = [[1, 'Lo escribí yo.', 'person']];
async function ask() {
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  await userEvent.click(await screen.findByRole('button', { name: 'Escribirlos' }));
}

test('with the assistant off there is nothing about it', async () => {
  writing(TWO, { is_on: false });
  open('/radar/p-lamp/ads?step=2');
  expect(await screen.findByRole('button', { name: 'Seguir' })).toBeVisible();
  expect(screen.queryByRole('link', { name: OFFER })).toBeNull();
});

test('it says what is sent and how many are left, and sends only that', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  const sheet = within(await screen.findByRole('dialog', { name: OFFER }));
  expect(sheet.getByText('Escribe otra versión de los tres, con tus respuestas. Las tuyas no se borran.')).toBeVisible();
  expect(sheet.getByText(/^Tus respuestas, lo que escribas aquí, el nombre del producto y el precio\. Nada de tus clientes ni de tus cuentas\./)).toBeVisible();
  expect(sheet.getByRole('link', { name: 'Quién lo recibe' })).toHaveAttribute('href', '/privacy');
  expect(await sheet.findByText('Te quedan 2 de 2 este mes. Con Premium, que viene pronto, serán 20.')).toBeVisible();
  expect(sheet.getByRole('radio', { name: 'Cercano' })).toBeChecked();
  await userEvent.click(sheet.getByRole('radio', { name: 'Con humor' }));
  await userEvent.type(sheet.getByLabelText('¿Algo que deba saber? (opcional)'), ' Es para niños ');
  await userEvent.click(sheet.getByRole('button', { name: 'Escribirlos' }));
  expect(await screen.findByRole('heading', { name: 'Esto escribió el asistente' })).toBeVisible();
  expect(server.write).toHaveBeenCalledExactlyOnceWith({ campaign: 'c-lamp', tone: 'funny', note: 'Es para niños' });
});

test('nothing takes the place of theirs until they say so', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await ask();
  const said = await card('Esto escribió el asistente');
  expect(screen.getByRole('heading', { name: 'Esto escribió el asistente' })).toHaveFocus();
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(said.text()).toContain('Léelos antes de usarlos: puede equivocarse. Uno decía algo que no contaste, así que ahí quedó el tuyo.');
  expect(screen.getByText(MOON.text)).toBeVisible();
  expect((await card('La confianza')).text()).toContain('Este sigue siendo el tuyo.');
  expect(kept(server)).toEqual(MINE);

  await userEvent.click(said.getByRole('button', { name: 'Usar estos dos' }));
  expect(await screen.findByText('Listo: ya son tus anuncios. Puedes cambiarlos cuando quieras.')).toHaveFocus();
  expect(kept(server)).toEqual([[1, MOON.text, 'assistant'], [2, TOUCH.text, 'assistant']]);
  expect(screen.queryByRole('heading', { name: 'Esto escribió el asistente' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Seguir' })).toBeVisible();
});

test('using one that they had left out brings it back', async () => {
  const server = writing();
  server.campaigns = [campaignRow({ ads: [adRow({ used: false })] })];
  open('/radar/p-lamp/ads?step=2');
  await ask();
  await userEvent.click(await screen.findByRole('button', { name: 'Usar estos dos' }));
  await waitFor(() => { expect(server.campaigns[0]?.ads.every(({ used }) => used)).toBe(true); });
  expect(kept(server)).toHaveLength(2);
});

test('they can stay with theirs', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await ask();
  await userEvent.click(await screen.findByRole('button', { name: 'Quedarme con los míos' }));
  expect(await screen.findByText('Siguen los tuyos.')).toHaveFocus();
  expect(screen.getByText('Lo escribí yo.')).toBeVisible();
  expect(kept(server)).toEqual(MINE);
});

test('one can be changed before using it, and it is then written by the person', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await ask();
  await userEvent.click(await screen.findByRole('link', { name: 'Cambiarlo: El problema' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'El problema' }));
  const text = sheet.getByLabelText('Lo que dice');
  expect(text).toHaveValue(MOON.text);
  await userEvent.clear(text);
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar' }));
  expect(sheet.getByRole('alert')).toHaveTextContent('Escribe lo que dice el anuncio.');
  await userEvent.type(text, 'Una luna para dormir. Últimas unidades.');
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
  expect((await card('El problema')).text()).toContain('1 cosa por revisar');
  expect(kept(server)).toEqual(MINE);
  await userEvent.click(screen.getByRole('button', { name: 'Usar estos dos' }));
  await waitFor(() => { expect(kept(server)).toEqual([[1, 'Una luna para dormir. Últimas unidades.', 'person'], [2, TOUCH.text, 'assistant']]); });
});

test('"this isn’t right" is written down with what it said, and that one isn’t used', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await ask();
  await userEvent.click(await screen.findByRole('link', { name: 'Esto no me cuadra: Verlo en acción' }));
  const sheet = within(await screen.findByRole('dialog', { name: 'Esto no me cuadra' }));
  await userEvent.type(sheet.getByLabelText('¿Qué debería saber? (opcional)'), 'Es amarilla');
  await userEvent.click(sheet.getByRole('button', { name: 'Guardar' }));
  expect(await screen.findByText('Quedó guardado, y ese no se usa. Sigue el tuyo.')).toHaveFocus();
  expect(server.corrections).toMatchObject([{ product_id: 'p-lamp', about: 'ad', note: 'Es amarilla', snapshot: { ad: { angle: 'seen', ...TOUCH } } }]);
  // It was the person who left it out, so nothing more is said of the assistant.
  expect((await card('Esto escribió el asistente')).text()).toContain('Uno decía algo que no contaste');
  await userEvent.click(screen.getByRole('button', { name: 'Usar este' }));
  await waitFor(() => { expect(kept(server)).toEqual([[1, MOON.text, 'assistant']]); });
});

test('leaving while it writes changes nothing, and what it wrote is there on coming back', async () => {
  let answer: (reply: DraftReply) => void = () => undefined;
  const server = writing();
  server.write = vi.fn(() => new Promise<DraftReply>((resolve) => { answer = resolve; }));
  const router = open('/radar/p-lamp/ads?step=2');
  await ask();
  expect(await screen.findByRole('heading', { name: 'El asistente está escribiendo' })).toHaveFocus();
  expect(screen.queryByRole('link', { name: OFFER })).toBeNull();
  await router.navigate('/radar/p-lamp');
  await waitFor(() => { expect(screen.queryByRole('heading', { name: 'El asistente está escribiendo' })).toBeNull(); });
  await router.navigate('/radar/p-lamp/ads?step=2');
  // It is still at it, so it can't be asked twice.
  expect(await screen.findByRole('heading', { name: 'El asistente está escribiendo' })).toBeVisible();
  answer(TWO);
  expect(await screen.findByRole('heading', { name: 'Esto escribió el asistente' })).toBeVisible();
  expect(kept(server)).toEqual(MINE);
  expect(server.write).toHaveBeenCalledTimes(1);
});

test.each([
  ['it fails', { kind: 'unavailable', why: 'failed' }, 'No salió ninguno que puedas usar. Esta vez no cuenta.'],
  ['it is refused', { kind: 'refused' }, 'El asistente no los quiso escribir. Mira si algo de tus respuestas o de la nota no va en un anuncio. Esta vez no cuenta.'],
  ['there is no money left', { kind: 'unavailable', why: 'cap' }, 'El asistente llegó a lo máximo que puede gastar este mes.'],
  ['it was turned off', { kind: 'unavailable', why: 'off' }, 'El asistente está apagado.'],
] as [string, DraftReply, string][])('when %s it says so, and theirs are still there', async (_, reply, why) => {
  const server = writing(reply);
  open('/radar/p-lamp/ads?step=2');
  await ask();
  const said = await card('No se pudo');
  expect(said.text()).toContain(why);
  expect(said.text()).toContain('Tus tres anuncios siguen ahí');
  expect(screen.getByRole('heading', { name: 'No se pudo' })).toHaveFocus();
  expect(screen.getByText('Lo escribí yo.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Seguir' })).toBeVisible();
  expect(kept(server)).toEqual(MINE);
});

test('with no connection nothing is sent, and it can be tried again with what was written', async () => {
  const server = writing();
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  await userEvent.type(await screen.findByLabelText('¿Algo que deba saber? (opcional)'), 'Es para niños');
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  await userEvent.click(screen.getByRole('button', { name: 'Escribirlos' }));
  const said = await card('No se pudo');
  expect(said.text()).toContain('Sin conexión, el asistente no puede escribir.');
  expect(server.write).not.toHaveBeenCalled();
  online.mockRestore();
  await userEvent.click(said.getByRole('button', { name: 'Intentar otra vez' }));
  expect(await screen.findByRole('heading', { name: 'Esto escribió el asistente' })).toBeVisible();
  expect(server.write).toHaveBeenCalledExactlyOnceWith({ campaign: 'c-lamp', tone: 'close', note: 'Es para niños' });
});

test('with none left it says until when, and nothing else is lost', async () => {
  const server = writing(TWO, { drafts_used: 2, drafts_again_on: '2027-01-01' });
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  const sheet = await screen.findByRole('dialog', { name: OFFER });
  expect(plain(sheet.textContent)).toContain('Ya lo usaste 2 veces en diciembre.Vuelves a tener 2 el 1 de enero.');
  expect(within(sheet).getByText('Tus tres anuncios siguen ahí, y puedes cambiarlos cuantas veces quieras.')).toBeVisible();
  expect(within(sheet).queryByRole('button', { name: 'Escribirlos' })).toBeNull();
  expect(within(sheet).getByRole('link', { name: 'Ver qué trae Premium' })).toHaveAttribute('href', '/more/plan');
  await userEvent.click(within(sheet).getByRole('link', { name: 'Seguir con los míos' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).toBeNull(); });
  expect(server.write).not.toHaveBeenCalled();
});

test('after too many tries in a day it says that it is until tomorrow', async () => {
  writing(TWO, { drafts_used: 1, drafts_again_on: '2026-12-24' });
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  expect(plain((await screen.findByRole('dialog', { name: OFFER })).textContent)).toContain('Por hoy ya no puedes pedirle más.Vuelve el 24 de diciembre.');
});

test('when the money of the month is what ran out, it says that', async () => {
  writing(TWO, { drafts_used: 1, drafts_again_on: '2027-01-01' });
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  expect(plain((await screen.findByRole('dialog', { name: OFFER })).textContent)).toContain('El asistente llegó a lo máximo que puede gastar este mes.Vuelve el 1 de enero.');
});

test('with Premium it doesn’t offer Premium', async () => {
  writing(TWO, { drafts_used: 1, drafts_most: 20 }).premium = true;
  open('/radar/p-lamp/ads?step=2');
  await userEvent.click(await screen.findByRole('link', { name: OFFER }));
  expect(await screen.findByText('Te quedan 19 de 20 este mes.')).toBeVisible();
});

test('if the price changes after they were written, it is said before and after using them', async () => {
  const server = writing({ kind: 'drafts', ads: [{ ...MOON, text: 'Una luna por $ 99.900.' }, null, null] });
  const router = open('/radar/p-lamp/ads?step=2');
  await ask();
  await screen.findByRole('button', { name: 'Usar este' });
  await router.navigate('/radar/p-lamp/check?open=numbers');
  const price = await screen.findByLabelText(/precio|venderlo|vendes/i);
  await userEvent.clear(price);
  await userEvent.type(price, '89900');
  await userEvent.click(screen.getByRole('button', { name: /Guardar/ }));
  await waitFor(() => { expect(server.checks[0]?.price).toBe(89_900); });
  await router.navigate('/radar/p-lamp/ads?step=2');
  await waitFor(async () => { expect((await card('El problema')).text()).toContain('Dice $ 99.900'); });
  await userEvent.click(screen.getByRole('button', { name: 'Usar este' }));
  await waitFor(async () => { expect((await card('El problema')).text()).toContain('Dice $ 99.900'); });
});

test('what the assistant wrote doesn’t change by itself with the answers, and it says who wrote it', async () => {
  const server = writing();
  server.campaigns = [campaignRow({ ads: [adRow({ text: MOON.text, written_by: 'assistant', proposed: 'Lo de antes' })] })];
  open('/radar/p-lamp/ads?step=2');
  const said = await card('El problema');
  expect(said.text()).toContain('Cambiaste tus respuestas o el precio. Este lo escribió el asistente, así que sigue igual.');
  expect(said.getByRole('button', { name: 'Dejarlo así: El problema' })).toBeVisible();
});
