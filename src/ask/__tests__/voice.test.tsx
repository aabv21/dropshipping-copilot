import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { BRUSH, december } from '../../test/december.ts';
import { profile } from '../../test/profile.ts';
import { arrive, open } from '../../test/screen.tsx';
import { fakeServer } from '../../test/server.ts';
import { fakeEar, fakeVoice } from '../../test/voice.ts';

beforeEach(arrive);
afterEach(() => {
  Reflect.deleteProperty(navigator, 'standalone');
  Reflect.deleteProperty(HTMLElement.prototype, 'innerText');
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Opens the panel. `knows` is someone who already read who turns the voice into text. */
const ask = async (path = '/', { knows = true } = {}) => {
  Object.assign(fakeServer(profile), december(), { products: [BRUSH] });
  if (knows) localStorage.setItem('voice-told', '1');
  open(path);
  await userEvent.click(await screen.findByRole('link', { name: 'Preguntar' }));
  return within(await screen.findByRole('dialog', { name: 'Pregúntale a la app' }));
};
const mic = () => screen.getByRole('button', { name: 'Hablar' });
const box = () => screen.getByLabelText('Tu pregunta');
/** Holds the button for as long as it takes to say something. */
const hold = () => { fireEvent.pointerDown(mic()); vi.setSystemTime(Date.now() + 2_000); };
const letGo = () => { fireEvent.pointerUp(mic()); };

test('while the microphone is held, what it hears is written in the box, and nothing is sent', async () => {
  const ear = fakeEar();
  const panel = await ask();
  hold();
  expect(ear).toMatchObject({ on: true, language: 'es-CO' });
  expect(panel.getByRole('heading', { name: 'Te escucho' })).toBeVisible();
  expect(mic()).toHaveAttribute('aria-pressed', 'true');
  ear.hear('cuánto me');
  ear.hear('cuánto me quedó', 'este mes');
  letGo();
  expect(ear.on).toBe(false);
  expect(box()).toHaveValue('cuánto me quedó este mes');
  expect(panel.queryByRole('heading', { name: 'Te escucho' })).not.toBeInTheDocument();
  // It can still be corrected: only the person sends it.
  expect(panel.queryByRole('heading', { name: '¿Cuánto me quedó este mes?' })).not.toBeInTheDocument();
  await userEvent.type(box(), '{Enter}');
  expect(await panel.findByRole('heading', { name: '¿Cuánto me quedó este mes?' })).toBeVisible();
});

test('a short touch leaves it listening until the next one', async () => {
  const ear = fakeEar();
  await ask();
  fireEvent.pointerDown(mic());
  letGo();
  expect(ear.on).toBe(true);
  fireEvent.pointerDown(mic());
  letGo();
  expect(ear).toMatchObject({ on: false, started: 1 });
});

test.each([['{Enter}'], [' ']])('the key «%s» starts it and stops it', async (key) => {
  const ear = fakeEar();
  await ask();
  mic().focus();
  await userEvent.keyboard(key);
  expect(ear.on).toBe(true);
  await userEvent.keyboard(key);
  expect(ear).toMatchObject({ on: false, started: 1 });
});

test('what was already written stays, and some phones repeat everything they heard before', async () => {
  const ear = fakeEar();
  await ask();
  await userEvent.type(box(), 'dime');
  hold();
  ear.hear('cuánto', 'cuánto me quedó', 'Cuánto me quedó este mes');
  letGo();
  expect(box()).toHaveValue('dime Cuánto me quedó este mes');
});

test('the first time it says who turns the voice into text, before listening', async () => {
  const ear = fakeEar();
  const panel = await ask('/', { knows: false });
  fireEvent.pointerDown(mic());
  letGo();
  expect(ear.started).toBe(0);
  expect(panel.getByText(/Tu navegador convierte tu voz en texto/)).toBeVisible();
  await userEvent.click(panel.getByRole('button', { name: 'Empezar a hablar' }));
  expect(ear.on).toBe(true);
  expect(panel.queryByText(/Tu navegador convierte tu voz en texto/)).not.toBeInTheDocument();
});

test.each([
  ['not-allowed', 'El navegador no deja usar el micrófono. Dale permiso en los ajustes de esta página, o escribe.'],
  ['network', 'Para hablarle hace falta conexión. Escribe tu pregunta.'],
  ['no-speech', 'No te escuché. Inténtalo otra vez, o escribe.'],
  ['audio-capture', 'No te escuché. Inténtalo otra vez, o escribe.'],
])('when it can’t listen (%s) it says what to do', async (answer, says) => {
  fakeEar({ answer });
  const panel = await ask();
  hold();
  letGo();
  expect(panel.getByText(says)).toBeVisible();
  expect(mic()).toBeEnabled();
});

test('a browser that never answers doesn’t leave the person waiting, and it can be tried again', async () => {
  const ear = fakeEar({ answer: 'nothing' });
  const panel = await ask();
  vi.useFakeTimers({ toFake: ['Date', 'setTimeout', 'clearTimeout'] });
  hold();
  act(() => { vi.advanceTimersByTime(4_000); });
  expect(panel.getByText('No te escuché. Inténtalo otra vez, o escribe.')).toBeVisible();
  hold();
  expect(ear.started).toBe(2);
});

test('where the app can’t listen, a phone says to use the microphone of its keyboard', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }));
  const panel = await ask();
  expect(panel.queryByRole('button', { name: 'Hablar' })).not.toBeInTheDocument();
  expect(panel.getByText('Para hablar, toca el micrófono del teclado.')).toBeVisible();
});

test('a computer that can’t listen says nothing: its keyboard has no microphone', async () => {
  const panel = await ask();
  expect(panel.queryByRole('button', { name: 'Hablar' })).not.toBeInTheDocument();
  expect(panel.queryByText(/micrófono/)).not.toBeInTheDocument();
});

test('an app installed on an iPhone can’t listen either, though it says it can', async () => {
  fakeEar({ phone: true });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: true });
  const panel = await ask();
  expect(panel.queryByRole('button', { name: 'Hablar' })).not.toBeInTheDocument();
  expect(panel.getByText('Para hablar, toca el micrófono del teclado.')).toBeVisible();
});

test('a phone that only finds out when it tries gives way to the keyboard', async () => {
  fakeEar({ phone: true, answer: 'service-not-allowed' });
  const panel = await ask();
  hold();
  expect(panel.queryByRole('button', { name: 'Hablar' })).not.toBeInTheDocument();
  expect(panel.getByText('Para hablar, toca el micrófono del teclado.')).toBeVisible();
});

test('closing the panel stops listening, and what comes late is lost', async () => {
  const ear = fakeEar();
  const panel = await ask();
  hold();
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await waitFor(() => { expect(screen.queryByRole('dialog')).not.toBeInTheDocument(); });
  expect(ear).toMatchObject({ on: false, dropped: 1 });
});

test('sending while it listens stops it, and nothing is written afterwards', async () => {
  const ear = fakeEar();
  await ask();
  fireEvent.pointerDown(mic());
  letGo();
  ear.hear('cuanto gane');
  await userEvent.click(screen.getByRole('button', { name: 'Preguntar' }));
  expect(ear).toMatchObject({ on: false, dropped: 1 });
  expect(box()).toHaveValue('');
});

test('nothing is read aloud until it is asked for in Más', async () => {
  const voice = fakeVoice();
  const panel = await ask('/more');
  await userEvent.click(panel.getByRole('button', { name: '¿Cómo se usa la app?' }));
  expect(voice.said).toEqual([]);
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await userEvent.click(await screen.findByRole('checkbox', { name: 'Leer las respuestas en voz alta' }));
  await userEvent.click(screen.getByRole('link', { name: 'Preguntar' }));
  await userEvent.click(screen.getByRole('button', { name: '¿Cuánto me quedó este mes?' }));
  await waitFor(() => { expect(voice.said.join(' ')).toContain('Sale de 20 entregas y 5 gastos de diciembre.'); });
  // The question isn't read back, and the sign of the money is said as what it is.
  expect(voice.said.join(' ')).not.toContain('¿Cuánto me quedó');
  expect(voice.said.join(' ')).toMatch(/[\d.]+ pesos/);
  expect(voice.said.join(' ')).not.toContain('$');
  expect(voice.language).toBe('es-CO');
});

test('it can be silenced, and it goes quiet when the panel closes or the person speaks', async () => {
  const voice = fakeVoice();
  const ear = fakeEar();
  localStorage.setItem('read-aloud', '1');
  const panel = await ask();
  await userEvent.click(panel.getByRole('button', { name: '¿Cómo se usa la app?' }));
  await userEvent.click(await panel.findByRole('button', { name: 'Dejar de leer' }));
  expect(panel.queryByRole('button', { name: 'Dejar de leer' })).not.toBeInTheDocument();
  await userEvent.click(panel.getByRole('button', { name: '¿Cuánto me quedó este mes?' }));
  await panel.findByRole('button', { name: 'Dejar de leer' });
  let before = voice.silenced;
  hold();
  expect(voice.silenced).toBeGreaterThan(before);
  letGo();
  expect(ear.on).toBe(false);
  await userEvent.click(panel.getByRole('button', { name: '¿Cómo van mis pruebas?' }));
  await panel.findByRole('button', { name: 'Dejar de leer' });
  voice.end();
  expect(panel.queryByRole('button', { name: 'Dejar de leer' })).not.toBeInTheDocument();
  before = voice.silenced;
  await userEvent.click(panel.getByRole('button', { name: 'Cerrar' }));
  await waitFor(() => { expect(voice.silenced).toBeGreaterThan(before); });
});
