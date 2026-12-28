// Web Push with the platform's own cryptography: RFC 8291 for the message, RFC 8292 for who sends it.
import { Buffer } from 'node:buffer';

/** What a device gives to be written to. */
export interface Device { p256dh: string; auth: string }
/** The app's own pair, as `scripts/push-keys.ts` writes it, and where a push service can write to about it. */
export interface PushKeys { publicKey: string; privateKey: string; contact: string }

type Bytes = Uint8Array<ArrayBuffer>;
const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const text = (value: string): Bytes => new TextEncoder().encode(value);
const read = (value: string): Bytes => new Uint8Array(Buffer.from(value, 'base64url'));
const write = (value: ArrayBuffer | Bytes) => Buffer.from(value instanceof Uint8Array ? value : new Uint8Array(value)).toString('base64url');

async function derive(salt: Bytes, from: ArrayBuffer | Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', from, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** The only size of record it uses: every message fits in one. */
const RECORD = 4096;

/** The pair and the salt are new each time: used twice, they would give the message away. */
export async function encrypt(message: string, { p256dh, auth }: Device): Promise<Bytes> {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(CURVE, true, ['deriveBits']);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const theirs = read(p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', publicKey));

  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, CURVE, false, []) }, privateKey, 256);
  const secret = await derive(read(auth), shared, new Uint8Array([...text('WebPush: info\0'), ...theirs, ...ours]), 32);
  const [key, iv] = await Promise.all([derive(salt, secret, text('Content-Encoding: aes128gcm\0'), 16), derive(salt, secret, text('Content-Encoding: nonce\0'), 12)]);

  const cipher = await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']);
  // The 2 says that this is the last record.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, cipher, new Uint8Array([...text(message), 2]));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, RECORD);
  return new Uint8Array([...salt, ...size, ours.length, ...ours, ...new Uint8Array(sealed)]);
}

const HALF_A_DAY = 12 * 3_600;

/** The header that says who sends it. It is good for one push service only. */
export async function vapid(endpoint: string, { publicKey, privateKey, contact }: PushKeys, now: Date): Promise<string> {
  const point = read(publicKey);
  const jwk = { kty: 'EC', crv: 'P-256', x: write(point.slice(1, 33)), y: write(point.slice(33)), d: privateKey };
  const signer = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(now.getTime() / 1_000) + HALF_A_DAY, sub: contact };
  const unsigned = [{ typ: 'JWT', alg: 'ES256' }, claims].map((part) => write(text(JSON.stringify(part)))).join('.');
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, text(unsigned));
  return `vapid t=${unsigned}.${write(signature)}, k=${publicKey}`;
}
