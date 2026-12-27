import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { fakeCamera, picture } from '../../test/camera.ts';
import { profile } from '../../test/profile.ts';
import { arrive, card, open } from '../../test/screen.tsx';
import { checkRow, fakeServer } from '../../test/server.ts';

beforeEach(arrive);
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const press = async (name: string) => { await userEvent.click(await screen.findByRole('button', { name })); };
const describeIt = async (name: string) => {
  const form = await card('¿Qué producto es?');
  await userEvent.type(form.getByLabelText('Nombre del producto'), name);
  await userEvent.selectOptions(form.getByLabelText('Comparar con'), 'México');
  await userEvent.selectOptions(form.getByLabelText('Tipo de producto'), 'Cocina');
  await userEvent.click(form.getByRole('button', { name: 'Empezar la revisión' }));
};

test('on a phone the button opens its own camera, and the photo is kept with the product', async () => {
  const server = fakeServer({ ...profile });
  const camera = fakeCamera({ phone: true });
  const router = open('/camera');
  const take = await screen.findByLabelText('Tomar una foto');
  expect(take).toHaveAttribute('capture', 'environment');
  await userEvent.upload(take, picture());

  expect(await screen.findByRole('img', { name: 'Tu foto' })).toHaveAttribute('src', 'data:image/jpeg;base64,AAAAAAAA');
  expect(screen.getByRole('heading', { name: '¿Qué producto es?' })).toHaveFocus();
  expect(server.photos).toEqual([]);
  expect(camera.ask).not.toHaveBeenCalled();
  await describeIt('Licuadora portátil');
  expect(await screen.findByRole('heading', { level: 1, name: 'Licuadora portátil' })).toBeVisible();
  expect(server.photos).toEqual([{ product_id: router.state.location.pathname.split('/').at(-1), image: 'data:image/jpeg;base64,AAAAAAAA' }]);
});

test('with as many products or photos as there can be, it says what to do', async () => {
  const server = fakeServer({ ...profile });
  server.products = Array.from({ length: 500 }, (_, index) => ({ id: `p-${String(index)}`, name: `Producto ${String(index)}` }));
  server.photos = Array.from({ length: 200 }, (_, index) => ({ product_id: `p-${String(index)}`, image: '' }));
  fakeCamera({ phone: true });
  open('/camera');
  await userEvent.upload(await screen.findByLabelText('Tomar una foto'), picture());
  await describeIt('Licuadora portátil');
  expect(await screen.findByText('Ya tienes 500 productos, que es lo máximo. Usa uno de los que ya tienes.')).toBeVisible();
  server.products.pop();
  await userEvent.click(screen.getByRole('button', { name: 'Empezar la revisión' }));
  expect(await screen.findByText('Ya guardaste 200 fotos, que es lo máximo. Quita la de otro producto para guardar esta.')).toBeVisible();
});

test('on a computer the photo comes from its camera, which goes off once it is taken', async () => {
  fakeServer({ ...profile });
  const { ask, track } = fakeCamera();
  open('/camera');
  await screen.findByRole('button', { name: 'Usar la cámara' });
  expect(ask).not.toHaveBeenCalled();
  await press('Usar la cámara');
  const video = await screen.findByLabelText('Lo que ve la cámara');
  expect(screen.getByRole('button', { name: 'Tomar la foto' })).toHaveAttribute('aria-disabled', 'true');
  // The button that was pressed is gone, and this one says what to answer.
  expect(screen.getByRole('button', { name: 'Tomar la foto' })).toHaveFocus();
  expect(screen.getByRole('button', { name: 'Tomar la foto' })).toHaveAccessibleDescription('Si el navegador te pregunta, elige Permitir.');
  fireEvent.loadedData(video);
  expect(screen.queryByText('Si el navegador te pregunta, elige Permitir.')).not.toBeInTheDocument();
  await press('Tomar la foto');
  expect(await screen.findByRole('img', { name: 'Tu foto' })).toBeVisible();
  expect(track.stop).toHaveBeenCalledOnce();

  await press('Tomar otra');
  expect(await screen.findByLabelText('Lo que ve la cámara')).toBeInTheDocument();
  expect(screen.queryByRole('img', { name: 'Tu foto' })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Tomar la foto' })).toHaveFocus();
});

test('when the camera gives no picture it says so, and it can be tried again', async () => {
  fakeServer({ ...profile });
  fakeCamera();
  open('/camera');
  await press('Usar la cámara');
  fireEvent.loadedData(await screen.findByLabelText('Lo que ve la cámara'));
  vi.stubGlobal('createImageBitmap', () => Promise.reject(new DOMException('no picture', 'InvalidStateError')));
  await press('Tomar la foto');
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos tomar la foto. Prueba otra vez.');
  expect(screen.getByLabelText('Lo que ve la cámara')).toBeInTheDocument();
});

test('leaving the page turns the camera off, even while the browser was still asking', async () => {
  fakeServer({ ...profile });
  const { ask, track } = fakeCamera();
  const asked = Promise.withResolvers<{ getTracks: () => (typeof track)[] }>();
  ask.mockReturnValue(asked.promise);
  open('/camera');
  await press('Usar la cámara');
  await waitFor(() => { expect(ask).toHaveBeenCalled(); });
  await userEvent.click(screen.getByRole('link', { name: 'Radar' }));
  asked.resolve({ getTracks: () => [track] });
  await waitFor(() => { expect(track.stop).toHaveBeenCalledOnce(); });
});

test('without permission it says how to allow it, and there is another way to go on', async () => {
  fakeServer({ ...profile });
  const { ask } = fakeCamera();
  ask.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
  open('/camera');
  await press('Usar la cámara');
  const help = await card('El navegador no deja usar la cámara');
  expect(help.getByRole('button', { name: 'Probar otra vez' })).toHaveFocus();
  expect(help.getAllByRole('listitem')).toHaveLength(3);
  expect(screen.getByLabelText(/^Elegir una imagen/)).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Escribir el nombre' })).toHaveAttribute('href', '/radar?open=new');
  await press('Probar otra vez');
  expect(await screen.findByLabelText('Lo que ve la cámara')).toBeInTheDocument();
});

test('with no camera to use it says so, not that it is forbidden', async () => {
  fakeServer({ ...profile });
  fakeCamera().ask.mockRejectedValueOnce(new DOMException('no', 'NotFoundError'));
  open('/camera');
  await press('Usar la cámara');
  expect((await card('No encontramos una cámara')).text()).toContain('Conéctala, o cierra el programa que la esté usando.');
});

test('a file that is not an image is refused with words, and the next one works', async () => {
  fakeServer({ ...profile });
  fakeCamera();
  open('/camera');
  // Dropping a file skips what the picker would let the person choose.
  await userEvent.setup({ applyAccept: false }).upload(await screen.findByLabelText(/^Elegir una imagen/), picture('list.pdf', 'application/pdf'));
  expect(await screen.findByRole('alert')).toHaveTextContent('No pudimos abrir ese archivo como imagen. Prueba con otro.');
  await userEvent.upload(screen.getByLabelText(/^Elegir una imagen/), picture());
  expect(await screen.findByRole('img', { name: 'Tu foto' })).toBeVisible();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await press('Tomar otra');
  expect(screen.getByLabelText(/^Elegir una imagen/)).toHaveFocus();
});

test('if the photo cannot be saved nothing is lost, and trying again leaves one product', async () => {
  const server = fakeServer({ ...profile });
  fakeCamera({ phone: true });
  open('/camera');
  await userEvent.upload(await screen.findByLabelText('Tomar una foto'), picture());
  server.photosFail = true;
  await describeIt('Licuadora portátil');
  expect(await screen.findByRole('alert')).toBeVisible();
  expect(screen.getByRole('img', { name: 'Tu foto' })).toBeVisible();
  server.photosFail = false;
  await press('Empezar la revisión');
  expect(await screen.findByRole('heading', { level: 1, name: 'Licuadora portátil' })).toBeVisible();
  expect(server.checks).toHaveLength(1);
  expect(server.photos).toHaveLength(1);
});

test('the product shows its photo, and it can be taken away', async () => {
  const server = fakeServer({ ...profile });
  server.products.push({ id: 'p', name: 'Licuadora portátil' });
  server.checks.push(checkRow({ product_id: 'p' }));
  server.photos.push({ product_id: 'p', image: 'data:image/jpeg;base64,AAAA' });
  open('/radar/p');
  await waitFor(() => { expect(document.querySelector('.top img')).toHaveAttribute('src', 'data:image/jpeg;base64,AAAA'); });
  await userEvent.click(screen.getByRole('link', { name: 'Cambiar los datos' }));
  const panel = within(await screen.findByRole('dialog', { name: 'Datos del producto' }));
  await userEvent.click(panel.getByRole('button', { name: 'Quitar la foto' }));
  await waitFor(() => { expect(document.querySelector('.top img')).toBeNull(); });
  expect(panel.queryByRole('button', { name: 'Quitar la foto' })).not.toBeInTheDocument();
  expect(panel.getByText('Quitamos la foto.')).toHaveFocus();
  expect(server.photos).toEqual([]);
});

test('the radar offers the camera too', async () => {
  fakeServer({ ...profile });
  open('/radar');
  expect(await screen.findByRole('link', { name: 'Tomar una foto' })).toHaveAttribute('href', '/camera');
});
