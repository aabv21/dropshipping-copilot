import { Buffer } from 'node:buffer';

import { expect, test } from 'vitest';

import { vapid } from '../../supabase/functions/_shared/push/encrypt.ts';
import { newKeys } from '../push-keys.ts';

test('the pair can sign, the secret is long, and the public one is the one the app needs', async () => {
  const file = new Map((await newKeys('mailto:owner@example.com')).trim().split('\n').map((line) => { const at = line.indexOf('='); return [line.slice(0, at), line.slice(at + 1)]; }));
  expect([...file.keys()]).toEqual(['PUSH_PUBLIC_KEY', 'PUSH_PRIVATE_KEY', 'PUSH_SECRET', 'PUSH_CONTACT']);
  const [publicKey = '', privateKey = '', secret = '', contact = ''] = file.values();
  expect(Buffer.from(publicKey, 'base64url')).toHaveLength(65);
  expect(Buffer.from(secret, 'base64url')).toHaveLength(32);
  expect(await vapid('https://web.push.apple.com/a', { publicKey, privateKey, contact }, new Date())).toContain(`k=${publicKey}`);
});

test('no two are the same, and a contact nobody can write to is refused', async () => {
  expect(await newKeys('https://example.com')).not.toBe(await newKeys('https://example.com'));
  await expect(newKeys('owner')).rejects.toThrow('mailto:');
  await expect(newKeys('mailto:a@example.com\nPUSH_SECRET=x')).rejects.toThrow('mailto:');
});
