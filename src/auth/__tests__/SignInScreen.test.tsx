import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { I18nProvider } from '../../i18n/I18nProvider.tsx';
import { SignInScreen } from '../SignInScreen.tsx';

const server = vi.hoisted(() => ({ signInWithOtp: vi.fn(), verifyOtp: vi.fn(), signInWithOAuth: vi.fn(), external: {} }));
vi.mock('../../lib/supabase.ts', () => ({
  supabase: { auth: server },
  enabledProviders: () => Promise.resolve(new Map(Object.entries(server.external))),
}));

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem('locale', 'es');
  sessionStorage.clear();
  for (const call of [server.signInWithOtp, server.verifyOtp, server.signInWithOAuth]) call.mockReset().mockResolvedValue({ error: null });
  server.external = {};
});
afterEach(() => {
  vi.useRealTimers();
});

const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(0); });
async function show(returnError: 'auth.error.not_invited' | null = null) {
  render(<I18nProvider><SignInScreen returnError={returnError} /></I18nProvider>);
  await settle();
}
async function send(label: string, value: string, button: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByRole('button', { name: button }));
  await settle();
}
const toCode = async () => { await show(); await send('Tu correo', 'ana@example.com', 'Enviarme el código'); };

test('from the email to the code, which the phone can fill in by itself', async () => {
  await toCode();
  const code = screen.getByLabelText('Código de 6 números');
  expect(code).toHaveFocus();
  expect(code).toHaveAttribute('inputmode', 'numeric');
  expect(code).toHaveAttribute('autocomplete', 'one-time-code');
  expect(screen.getByText('ana@example.com')).toBeVisible();
  await send('Código de 6 números', '123 456', 'Entrar');
  expect(server.verifyOtp).toHaveBeenCalledWith({ email: 'ana@example.com', token: '123456', type: 'email' });
});

test('a mistake is announced, tied to its field, and goes away when it is corrected', async () => {
  await show();
  await send('Tu correo', 'ana', 'Enviarme el código');
  const email = screen.getByLabelText('Tu correo');
  expect(screen.getByRole('alert')).toHaveTextContent('Escribe tu correo completo');
  expect(email).toHaveAccessibleDescription(/Escribe tu correo completo/);
  expect(email).toBeInvalid();
  expect(email).toHaveFocus();
  fireEvent.change(email, { target: { value: 'ana@example.com' } });
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('another code can be asked for after 60 seconds, and the wait is shown', async () => {
  await toCode();
  expect(screen.getByText('1:00')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Enviar otro código' })).not.toBeInTheDocument();
  await act(async () => { await vi.advanceTimersByTimeAsync(18_000); });
  expect(screen.getByText('0:42')).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(42_000); });
  fireEvent.click(screen.getByRole('button', { name: 'Enviar otro código' }));
  await settle();
  expect(server.signInWithOtp).toHaveBeenCalledTimes(2);
  expect(screen.getByText('1:00')).toBeVisible();
});

test('a phone that reloads the app while they read their email brings them back to the code', async () => {
  await toCode();
  await act(async () => { await vi.advanceTimersByTimeAsync(18_000); });
  cleanup();
  await show();
  expect(screen.getByLabelText('Código de 6 números')).toBeVisible();
  expect(screen.getByText('ana@example.com')).toBeVisible();
  expect(screen.getByText('0:42')).toBeVisible();
  await send('Código de 6 números', '123456', 'Entrar');
  expect(server.verifyOtp).toHaveBeenCalledWith({ email: 'ana@example.com', token: '123456', type: 'email' });
  cleanup();
  await show();
  expect(screen.getByLabelText('Tu correo')).toHaveValue('');
});

test('a code that no longer works is not asked for', async () => {
  await toCode();
  cleanup();
  await act(async () => { await vi.advanceTimersByTimeAsync(3_600_000); });
  await show();
  expect(screen.getByLabelText('Tu correo')).toBeVisible();
});

test('the email can be changed without losing what was typed', async () => {
  await toCode();
  fireEvent.click(screen.getByRole('button', { name: 'Usar otro correo' }));
  expect(screen.getByLabelText('Tu correo')).toHaveValue('ana@example.com');
});

test('only the ways to sign in that the server has switched on are offered', async () => {
  await show();
  expect(screen.queryByRole('button', { name: /Google|Apple/ })).not.toBeInTheDocument();
});

test('with Google switched on, its button appears and Apple’s does not', async () => {
  server.external = { google: true, apple: false };
  await show();
  expect(screen.queryByRole('button', { name: /Apple/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Continuar con Google' }));
  await settle();
  expect(server.signInWithOAuth).toHaveBeenCalledWith({ provider: 'google', options: { redirectTo: location.origin } });
});

test('someone sent back by Google reads why they could not get in', async () => {
  await show('auth.error.not_invited');
  expect(screen.getByRole('alert')).toHaveTextContent('Este correo no tiene invitación');
});
