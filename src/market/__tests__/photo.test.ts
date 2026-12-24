import { afterEach, expect, test, vi } from 'vitest';

import { fakeCamera, picture } from '../../test/camera.ts';
import { shrink } from '../photo.ts';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

test('a photo is made small, and keeps its shape', async () => {
  const { drawn } = fakeCamera();
  expect(await shrink(picture())).toBe('data:image/jpeg;base64,AAAAAAAA');
  expect(drawn).toEqual([{ width: 480, height: 360 }]);
});

test('one that is already small is not stretched', async () => {
  const { drawn } = fakeCamera();
  vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width: 200, height: 300, close: () => undefined }));
  await shrink(picture());
  expect(drawn).toEqual([{ width: 200, height: 300 }]);
});

test('with a lot of detail it loses quality until it fits', async () => {
  const camera = fakeCamera();
  camera.size = (quality) => quality * 200_000;
  expect((await shrink(picture())).length).toBeLessThanOrEqual(120_000);
});

test('a file that is not an image is refused', async () => {
  fakeCamera();
  await expect(shrink(picture('list.pdf', 'application/pdf'))).rejects.toThrow();
});
