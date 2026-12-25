import type { NICHES } from '../niches.ts';
import type { Angle } from './write.ts';

type Niche = (typeof NICHES)[number];

/** Once can be luck. */
const ENOUGH = 2;

/**
 * The way of telling it that has worked best in a category, from its finished tests with ads to compare. Null while nothing stands out.
 * Worked out each time and never stored: correcting an order can change it.
 */
export function bestAngle(finished: readonly { niche: Niche; best: Angle | null }[], niche: Niche): { angle: Angle; won: number; of: number } | null {
  const alike = finished.filter((one) => one.niche === niche);
  const won = (angle: Angle) => alike.filter(({ best }) => best === angle).length;
  const [first, second] = [...new Set(alike.flatMap(({ best }) => best ?? []))].map((angle) => ({ angle, won: won(angle) })).sort((a, b) => b.won - a.won);
  return first === undefined || first.won < ENOUGH || first.won === second?.won ? null : { ...first, of: alike.length };
}

/** The way that sold least in a test. Null if there is none, also when it depends on the orders that say no ad. */
export function leastAngle(ads: readonly { angle: Angle; orders: number }[], untold: number): Angle | null {
  const [least, next] = [...ads].sort((a, b) => a.orders - b.orders);
  return least !== undefined && next !== undefined && least.orders + untold < next.orders ? least.angle : null;
}
