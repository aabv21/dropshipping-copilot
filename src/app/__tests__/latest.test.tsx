import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { profile } from '../../test/profile.ts';
import { arrive, open } from '../../test/screen.tsx';
import { fakeServer } from '../../test/server.ts';
import { withVacuum } from '../../test/vacuum.ts';

// A form opened on the copy of the device must not save that copy over what was changed in another one.
beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Something changes in another device, and this one finds out. */
async function meanwhile(change: () => void, seen: () => void) {
  change();
  vi.setSystemTime(Date.now() + 5 * 60_000);
  act(() => { window.dispatchEvent(new Event('visibilitychange')); });
  await waitFor(seen);
}
const panel = async () => within(await screen.findByRole('dialog'));
const save = (name: string) => userEvent.click(screen.getByRole('button', { name }));

test('the profile', async () => {
  const server = fakeServer({ ...profile, display_name: 'Ana', sells_on: [], niches_liked: [], niches_never: [] });
  open('/more?open=profile');
  const form = await panel();
  await userEvent.type(form.getByLabelText('Nombre'), ' María');
  await meanwhile(() => { server.profile = { ...server.profile, display_name: 'Anita', sells_on: ['whatsapp'], niches_never: ['health'] }; }, () => { expect(form.getByLabelText('WhatsApp')).toBeChecked(); });
  expect(form.getByLabelText('Nombre')).toHaveValue('Ana María');
  await save('Guardar perfil');
  await waitFor(() => { expect(server.profile).toMatchObject({ display_name: 'Ana María', sells_on: ['whatsapp'], niches_never: ['health'] }); });
});

test('what they are told', async () => {
  const server = fakeServer(profile);
  open('/notices?open=choose');
  const form = await panel();
  await userEvent.click(form.getByLabelText('Cómo me fue en la semana'));
  await meanwhile(() => { server.profile = { ...server.profile, notify_late: false }; }, () => { expect(form.getByLabelText('Pedidos que se demoran')).not.toBeChecked(); });
  await save('Guardar');
  await waitFor(() => { expect(server.profile).toMatchObject({ notify_week: true, notify_late: false }); });
});

test('the numbers of a product', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=numbers');
  const form = await panel();
  await userEvent.clear(form.getByLabelText('A cuánto lo vendes'));
  await userEvent.type(form.getByLabelText('A cuánto lo vendes'), '129.900');
  await meanwhile(() => { server.checks = server.checks.map((check) => ({ ...check, cost: 25_000 })); }, () => { expect(form.getByLabelText('Cuánto te cuesta')).toHaveValue('25.000'); });
  await save('Guardar las cuentas');
  await waitFor(() => { expect(server.checks[0]).toMatchObject({ price: 129_900, cost: 25_000 }); });
});

test('what a product is', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum?open=details');
  const form = await panel();
  await userEvent.type(form.getByLabelText('Nombre del producto'), ' XL');
  await meanwhile(() => { server.checks = server.checks.map((check) => ({ ...check, name_there: 'Car vacuum' })); }, () => { expect(form.getByDisplayValue('Car vacuum')).toBeVisible(); });
  await save('Guardar cambios');
  await waitFor(() => { expect(server.checks[0]).toMatchObject({ name_there: 'Car vacuum' }); });
});

test('the answers about a product, and what was seen on each page', async () => {
  const server = withVacuum();
  open('/radar/p-vacuum');
  const answer = (question: RegExp, name: string) => within(screen.getByRole('group', { name: question })).getByRole('radio', { name });
  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar: Cómo es el producto' }));
  await userEvent.click(answer(/video corto/, 'No'));
  await meanwhile(() => { server.checks = server.checks.map((check) => ({ ...check, q_big: 'yes' })); }, () => { expect(answer(/grande, pesado/, 'Sí')).toBeChecked(); });
  await save('Guardar');
  await waitFor(() => { expect(server.checks[0]).toMatchObject({ q_video: 'no', q_big: 'yes' }); });

  await userEvent.click(await screen.findByRole('button', { name: 'Cambiar: Anuncios en Facebook e Instagram' }));
  await meanwhile(() => { server.seen = server.seen.map((one) => (one.source === 'ads_here' ? { ...one, ads: 9 } : one)); }, () => { expect(screen.getByRole('textbox')).toHaveValue('9'); });
});
