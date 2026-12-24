import { Buffer } from 'node:buffer';
import { createDecipheriv, createECDH, hkdfSync, randomBytes } from 'node:crypto';

import { expect, test } from 'vitest';

import { encrypt, vapid } from '../encrypt.ts';
import { newPair } from './pair.ts';

const raw = (text: string) => new Uint8Array(Buffer.from(text, 'base64url'));
const browser = createECDH('prime256v1');
const DEVICE = { p256dh: browser.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') };
const SENDER = await newPair();

/** What a browser does with it, written apart from the RFCs (8291 and 8188) with Node's own functions. */
function open(body: Uint8Array): string {
  const [salt, theirs, sealed] = [body.slice(0, 16), body.slice(21, 86), body.slice(86)];
  const derive = (from: Buffer, using: Uint8Array, info: Buffer | string, length: number) => Buffer.from(hkdfSync('sha256', from, using, info, length));
  const secret = derive(browser.computeSecret(theirs), raw(DEVICE.auth), Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), theirs]), 32);
  const decipher = createDecipheriv('aes-128-gcm', derive(secret, salt, 'Content-Encoding: aes128gcm\0', 16), derive(secret, salt, 'Content-Encoding: nonce\0', 12));
  decipher.setAuthTag(sealed.slice(-16));
  const text = Buffer.concat([decipher.update(sealed.slice(0, -16)), decipher.final()]);
  // The mark of the last record.
  expect(text.at(-1)).toBe(2);
  return text.subarray(0, -1).toString();
}

test('the browser it is for can read it', async () => {
  const body = await encrypt('Una prueba llegó a su límite', DEVICE);
  // How big a record is, and the length of the key that follows.
  expect(Buffer.from(body.slice(16, 21)).toString('hex')).toBe('0000100041');
  expect(open(body)).toBe('Una prueba llegó a su límite');
});

test('the same message is never written twice the same way', async () => {
  const [one, other] = await Promise.all([encrypt('hello', DEVICE), encrypt('hello', DEVICE)]);
  expect(Buffer.from(one).equals(Buffer.from(other))).toBe(false);
  expect(Buffer.from(one.slice(0, 16)).equals(Buffer.from(other.slice(0, 16)))).toBe(false);
});

test('a device whose key is not one is refused', async () => {
  await expect(encrypt('hello', { ...DEVICE, p256dh: `B${'A'.repeat(86)}` })).rejects.toThrow();
});

test('who sends it is signed for that push service only, and for half a day', async () => {
  const now = new Date('2026-12-24T12:00:00Z');
  const header = await vapid('https://push.example.net/send/abc?x=1', { ...SENDER, contact: 'mailto:owner@example.com' }, now);
  const [, token = '', key] = /^vapid t=([\w-]+\.[\w-]+\.[\w-]+), k=([\w-]+)$/.exec(header) ?? [];
  expect(key).toBe(SENDER.publicKey);
  const [head = '', claims = '', signature = ''] = token.split('.');
  expect(JSON.parse(Buffer.from(head, 'base64url').toString())).toEqual({ typ: 'JWT', alg: 'ES256' });
  expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toEqual({ aud: 'https://push.example.net', exp: now.getTime() / 1_000 + 12 * 3_600, sub: 'mailto:owner@example.com' });
  const verifier = await crypto.subtle.importKey('raw', raw(SENDER.publicKey), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, verifier, raw(signature), new TextEncoder().encode(`${head}.${claims}`))).toBe(true);
});
