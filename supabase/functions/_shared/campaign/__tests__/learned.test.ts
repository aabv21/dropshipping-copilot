import { describe, expect, test } from 'vitest';

import type { Angle } from '../write.ts';
import { bestAngle, leastAngle } from '../learned.ts';

const won = (...best: (Angle | null)[]) => best.map((one) => ({ niche: 'home' as const, best: one }));

describe('the ad to start from', () => {
  test('the one that worked best in two tests of that category, out of all of them', () => {
    expect(bestAngle(won('seen', 'trust', 'seen'), 'home')).toEqual({ angle: 'seen', won: 2, of: 3 });
    expect(bestAngle(won('seen', null, null, 'seen'), 'home')).toEqual({ angle: 'seen', won: 2, of: 4 });
  });
  test('once is luck, and a tie is no answer', () => {
    expect(bestAngle(won('seen'), 'home')).toBeNull();
    expect(bestAngle(won('seen', 'trust', 'problem'), 'home')).toBeNull();
    expect(bestAngle(won('seen', 'trust', 'seen', 'trust'), 'home')).toBeNull();
    expect(bestAngle([], 'home')).toBeNull();
  });
  test('what happened in another category says nothing of this one', () => {
    expect(bestAngle([...won('seen'), { niche: 'kitchen', best: 'seen' }], 'home')).toBeNull();
    expect(bestAngle(won('seen', 'seen'), 'kitchen')).toBeNull();
  });
});

describe('the ad that sold least', () => {
  const ads = (...orders: number[]) => orders.map((n, index) => ({ angle: (['problem', 'seen', 'trust'] as const)[index] ?? 'trust', orders: n }));
  test('the one with fewer orders than any other', () => {
    expect(leastAngle(ads(0, 2, 1), 0)).toBe('problem');
  });
  test('nothing if two sold the same, if there was only one, or if the orders that say no ad could change it', () => {
    expect(leastAngle(ads(0, 0, 3), 0)).toBeNull();
    expect(leastAngle(ads(1), 0)).toBeNull();
    expect(leastAngle(ads(0, 2, 1), 1)).toBeNull();
    expect(leastAngle([], 0)).toBeNull();
  });
});
