import { vi } from 'vitest';

/** What the browser gives and the test page lacks: pictures of 1,200 by 900, and a camera. `phone` is a screen used with the fingers. */
export function fakeCamera({ phone = false } = {}) {
  const track = { stop: vi.fn() };
  const camera = {
    track,
    /** What the browser answers when the camera is asked for. */
    ask: vi.fn(() => Promise.resolve({ getTracks: () => [track] })),
    drawn: [] as { width: number; height: number }[],
    /** The length of the photo at each quality. */
    size: (quality: number): number => (quality > 0 ? 8 : 0),
  };
  vi.stubGlobal('matchMedia', () => ({ matches: phone }));
  vi.stubGlobal('createImageBitmap', (source: Blob | HTMLVideoElement) =>
    (source instanceof Blob && !source.type.startsWith('image/') ? Promise.reject(new DOMException('not an image', 'InvalidStateError')) : Promise.resolve({ width: 1_200, height: 900, close: () => undefined })));
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: camera.ask } });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ fillRect: () => undefined, drawImage: (_: unknown, _x: number, _y: number, width: number, height: number) => { camera.drawn.push({ width, height }); } }) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation((_type, quality) => `data:image/jpeg;base64,${'A'.repeat(camera.size(quality as number))}`);
  return camera;
}
export const picture = (name = 'cup.png', type = 'image/png') => new File(['x'], name, { type });
