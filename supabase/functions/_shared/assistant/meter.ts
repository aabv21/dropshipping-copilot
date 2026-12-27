import type { Fetch } from './types.ts';

/** What the database sets aside for each message, each time the ads are written and each photo, in millionths of a dollar: `private.assistant_reserve()`. */
export const RESERVE_MICROS = 10_000;
export const DRAFT_RESERVE_MICROS = 50_000;
export const PHOTO_RESERVE_MICROS = 5_000;

/** Something that went wrong, in words that can be written down: never what was sent or received. */
export class Failure extends Error {}

export interface Meter {
  /** Counts the most a request can cost before making it, and refuses it if that doesn't fit. The result changes it for what it did cost. */
  hold: (worst: number) => (cost: number) => void;
  total: () => number;
}

/** What one request of a person has cost so far, and the `most` it can. */
export function meter(most = RESERVE_MICROS): Meter {
  let sum = 0;
  return {
    hold: (worst) => {
      if (sum + worst > most) throw new Failure('too expensive');
      sum += worst;
      return (cost) => { sum += cost - worst; };
    },
    total: () => Math.ceil(sum),
  };
}

export interface Provider { fetch: Fetch; key: string; signal: AbortSignal; meter: Meter }

/** One request that costs money. With no answer, or one with no account of its use, it counts as the most it could cost. */
export async function pay({ name, url, headers, body, worst, cost }: {
  name: string; url: string; headers: Record<string, string>; body: unknown;
  /** No text has more tokens than bytes. */
  worst: (bytes: number) => number;
  cost: (usage: ReadonlyMap<string, number>) => number;
}, { fetch, signal, meter: money }: Provider): Promise<Record<string, unknown>> {
  const text = JSON.stringify(body);
  const settle = money.hold(worst(new TextEncoder().encode(text).length));
  const response = await fetch(url, { method: 'POST', redirect: 'error', signal, headers: { 'content-type': 'application/json', ...headers }, body: text })
    .catch(() => { throw new Failure(`${name} silent`); });
  if (!response.ok) {
    settle(0);
    throw new Failure(`${name} ${String(response.status)}`);
  }
  const answer = await response.json().catch(() => null) as Record<string, unknown> | null;
  if (typeof answer !== 'object' || answer === null || typeof answer.usage !== 'object' || answer.usage === null) throw new Failure(`${name} shape`);
  const usage = new Map(Object.entries(answer.usage).filter((entry): entry is [string, number] => typeof entry[1] === 'number'));
  if (!usage.has('input_tokens') || !usage.has('output_tokens')) throw new Failure(`${name} shape`);
  settle(cost(usage));
  return answer;
}
