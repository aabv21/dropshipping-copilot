// `pnpm push:keys mailto:<your email>`: makes the keys of the notices on the phone, once, and leaves them in `.env.push`.
// It prints only the public one.

import { Buffer } from 'node:buffer';
import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const FILE = fileURLToPath(new URL('../.env.push', import.meta.url));

/** The four settings of `send-push`. The push services ask for a contact, to write to if something goes wrong. */
export async function newKeys(contact: string): Promise<string> {
  if (!/^(mailto:[^\s@]+@[^\s@]+|https:\/\/\S+)$/.test(contact)) throw new Error('Usage: pnpm push:keys mailto:<your email> (or an https address)');
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const { d = '' } = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const open = Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url');
  return `PUSH_PUBLIC_KEY=${open}\nPUSH_PRIVATE_KEY=${d}\nPUSH_SECRET=${randomBytes(32).toString('base64url')}\nPUSH_CONTACT=${contact}\n`;
}

if (import.meta.main) {
  try {
    const keys = await newKeys(process.argv[2] ?? '');
    // `wx` refuses to write over them: with others, every device that said yes would stop getting notices.
    writeFileSync(FILE, keys, { flag: 'wx', mode: 0o600 });
    console.log(`Wrote ${FILE}. The rest is in docs/owner-runbook.md.\nThe app needs only this one:\nVITE_PUSH_PUBLIC_KEY=${/^PUSH_PUBLIC_KEY=(.*)$/m.exec(keys)?.[1] ?? ''}`);
  } catch (error) {
    console.error(error instanceof Error && 'code' in error && error.code === 'EEXIST' ? `${FILE} already exists. New keys would leave every device without notices: delete it first if that is what you want.` : (error as Error).message);
    process.exitCode = 1;
  }
}
