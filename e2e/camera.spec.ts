import { expect, type Page, test } from '@playwright/test';

import { admin, removeInvited } from '../integration/stack.ts';
import { claudeSays } from '../supabase/functions/_shared/assistant/__tests__/sample.ts';
import { arriveSignedIn, checkScreen, NO_WORKER, withAssistant } from './helpers.ts';

test.use(NO_WORKER);
test.afterAll(removeInvited);

/** Where it was taken. The word "Exif" isn't looked for: Safari's engine writes a part of its own with that name, that only has the size. */
const PLACE = /GPS|4\.6097/;

/** A photo as phones make them: large, and with where it was taken written inside. */
async function phonePhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [3_000, 4_000];
    const pen = canvas.getContext('2d');
    if (pen !== null) {
      pen.fillStyle = '#c33';
      pen.fillRect(500, 500, 2_000, 3_000);
    }
    return canvas.toDataURL('image/jpeg').split(',')[1] ?? '';
  });
  const photo = Buffer.from(base64, 'base64');
  const place = Buffer.from('Exif\0\0GPS 4.6097,-74.0817');
  const size = Buffer.alloc(2);
  size.writeUInt16BE(place.length + 2);
  return Buffer.concat([photo.subarray(0, 2), Buffer.from([0xff, 0xe1]), size, place, photo.subarray(2)]);
}

async function describeIt(page: Page, name: string) {
  await page.getByLabel('Nombre del producto').fill(name);
  await page.getByLabel('Comparar con').selectOption('México');
  await page.getByLabel('Tipo de producto').selectOption('Cocina');
  await page.getByRole('button', { name: 'Empezar la revisión' }).click();
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
}

test('a photo from the device starts a check, without the place where it was taken', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Mar');
  await page.getByRole('link', { name: 'Cámara' }).click();
  await checkScreen(page, 'the camera');

  await page.getByLabel(/^Elegir una imagen/).setInputFiles({ name: 'list.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not a photo') });
  await expect(page.getByRole('alert')).toContainText('No pudimos abrir ese archivo');
  await checkScreen(page, 'a file that is not an image');

  const photo = await phonePhoto(page);
  expect(photo.toString('latin1')).toMatch(PLACE);
  await page.getByLabel(/^Elegir una imagen/).setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(page.getByRole('img', { name: 'Tu foto' })).toBeVisible();
  await expect(page.getByRole('heading', { name: '¿Qué producto es?' })).toBeFocused();
  await checkScreen(page, 'the photo and what it is');
  const kept = async () => (await admin.from('product_photos').select('image').eq('user_id', id).throwOnError()).data;
  expect(await kept()).toEqual([]);

  await describeIt(page, 'Licuadora portátil');
  const [saved] = await kept();
  expect(saved?.image.length).toBeLessThanOrEqual(120_000);
  expect(Buffer.from(saved?.image.split(',')[1] ?? '', 'base64').toString('latin1')).not.toMatch(PLACE);
  await page.reload();
  const thumb = page.locator('.top img');
  await expect(thumb).toBeVisible();
  expect(await thumb.evaluate((image: HTMLImageElement) => [image.naturalWidth, image.naturalHeight])).toEqual([360, 480]);

  await page.getByRole('link', { name: 'Cambiar los datos' }).click();
  await checkScreen(page, 'the details, with the photo');
  await page.getByRole('button', { name: 'Quitar la foto' }).click();
  await expect(thumb).toBeHidden();
  expect(await kept()).toEqual([]);
  await checkScreen(page, 'the details, without a photo');
  await page.getByLabel('Ponerle una foto').setInputFiles({ name: 'photo.jpg', mimeType: 'image/jpeg', buffer: photo });
  await expect(page.getByRole('button', { name: 'Quitar la foto' })).toBeFocused();
  expect(await kept()).toHaveLength(1);
});

test('on a computer the photo comes from its camera', async ({ page, hasTouch }) => {
  test.skip(hasTouch, 'a phone opens its own camera app');
  await arriveSignedIn(page, 'Sol');
  await page.goto('/camera');
  // The first answer is no.
  await page.evaluate(() => {
    const { mediaDevices } = navigator;
    const ask = mediaDevices.getUserMedia.bind(mediaDevices);
    mediaDevices.getUserMedia = () => {
      mediaDevices.getUserMedia = ask;
      return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
    };
  });
  await page.getByRole('button', { name: 'Usar la cámara' }).click();
  await expect(page.getByRole('heading', { name: 'El navegador no deja usar la cámara' })).toBeVisible();
  await checkScreen(page, 'the camera is not allowed');

  await page.getByRole('button', { name: 'Probar otra vez' }).click();
  await expect(page.getByRole('button', { name: 'Tomar la foto' })).toHaveAttribute('aria-disabled', 'false');
  await checkScreen(page, 'what the camera sees');
  await page.getByRole('button', { name: 'Tomar la foto' }).click();
  await expect(page.getByRole('img', { name: 'Tu foto' })).toBeVisible();
  await describeIt(page, 'Lámpara de luna');
  await expect(page.locator('.top img')).toBeVisible();
});

test('on a phone the button opens its camera app', async ({ page, hasTouch }) => {
  test.skip(!hasTouch, 'a computer has no camera app');
  await arriveSignedIn(page, 'Luz');
  await page.goto('/camera');
  await expect(page.getByLabel('Tomar una foto')).toHaveAttribute('capture', 'environment');
  await expect(page.getByRole('button', { name: 'Usar la cámara' })).toHaveCount(0);
});

test('the assistant says what the product is, and the person saves it', async ({ page }) => {
  const { id } = await arriveSignedIn(page, 'Luz');
  const seen = { is_clear: false, name: '', english: '', niche: 'none', brand: false };
  const says = (what: object) => claudeSays({ type: 'text', text: JSON.stringify({ ...seen, ...what }) });
  await withAssistant(page, [says({}), says({ is_clear: true, name: 'Licuadora portátil', english: 'Portable blender', niche: 'kitchen', brand: true })]);
  const sent: string[] = [];
  page.on('request', (request) => { if (request.url().endsWith('/functions/v1/photo') && request.method() === 'POST') sent.push(request.postData() ?? ''); });
  await page.goto('/camera');
  const photo = { name: 'photo.jpg', mimeType: 'image/jpeg', buffer: await phonePhoto(page) };
  await page.getByLabel(/^Elegir una imagen/).setInputFiles(photo);
  await expect(page.getByRole('button', { name: 'Reconocerlo' })).toBeVisible();
  await checkScreen(page, 'the photo, and where it would go');
  expect(sent).toEqual([]);
  await page.getByRole('button', { name: 'Reconocerlo' }).click();
  await expect(page.getByText('No se ve claro qué producto es.')).toBeFocused();
  await checkScreen(page, 'a photo with nothing clear');

  await page.getByRole('button', { name: 'Tomar otra' }).click();
  await page.getByLabel(/^Elegir una imagen/).setInputFiles(photo);
  await page.getByRole('button', { name: 'Reconocerlo' }).click();
  await expect(page.getByRole('heading', { name: '¿Es esto?' })).toBeFocused();
  await checkScreen(page, 'what the assistant saw');
  // The photo leaves with nothing else: not where it was taken, nor whose it is.
  for (const body of sent) {
    expect(Object.keys(JSON.parse(body) as object)).toEqual(['photo']);
    expect(Buffer.from((JSON.parse(body) as { photo: string }).photo.split(',')[1] ?? '', 'base64').toString('latin1')).not.toMatch(PLACE);
  }
  expect(sent).toHaveLength(2);
  expect((await admin.from('products').select('id').eq('user_id', id).throwOnError()).data).toEqual([]);
  await page.getByRole('button', { name: 'Empezar la revisión' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Licuadora portátil' })).toBeVisible();
});
