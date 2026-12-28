/** Whole pesos per order. `back` is what a returned one costs, and `arrives` the percentage of orders delivered, from 1 to 100. */
export interface Lines { price: number; cost: number; fees: number; shipping: number; back: number; arrives: number; resells: boolean }

/** What should be left of each sale after ads, in percent. */
export const TARGET_MARGIN = 15;
/** What to set aside to get one order while the person has no average of their own, in percent of the price. */
export const AD_SHARE = 25;

/** Both amounts of an order sent, times 10,000: whole numbers, so nothing is lost before comparing. */
function exact({ price, cost, fees, shipping, back, arrives, resells }: Lines) {
  const lost = 100 - arrives;
  const beforeAds = 100 * (arrives * (price - cost - fees) - 100 * shipping - lost * back - (resells ? 0 : lost * cost));
  return { beforeAds, adRoom: beforeAds - TARGET_MARGIN * arrives * price };
}

/** Per order sent. `beforeAds` is also the most an ad can cost before losing money, and `adRoom` is that after the target margin. Rounded down: what they allow is never too much. */
export function unitEconomics(lines: Lines): { beforeAds: number; adRoom: number } {
  const { beforeAds, adRoom } = exact(lines);
  return { beforeAds: Math.floor(beforeAds / 10_000), adRoom: Math.floor(adRoom / 10_000) };
}

/**
 * Where the price of a delivered sale goes, the ones that never arrived included. `ads` is per order sent; without it, ads get
 * everything left after the target margin.
 */
export function perSale({ price, cost, fees, shipping, back, arrives, resells }: Lines, ads?: number): { product: number; shipping: number; fees: number; ads: number; kept: number } {
  const lost = (100 - arrives) / arrives;
  const product = Math.round(cost + (resells ? 0 : lost * cost));
  const sending = Math.round((100 * shipping) / arrives + lost * back);
  const rest = price - product - sending - fees;
  const kept = ads === undefined ? Math.round((TARGET_MARGIN * price) / 100) : rest - Math.round((100 * ads) / arrives);
  return { product, shipping: sending, fees, ads: rest - kept, kept };
}

/** What getting an order takes: the person's own average, or a share of the price. */
export const adsNeeded = (price: number, ownAds: number | null): number => ownAds ?? (AD_SHARE * price) / 100;

export const works = (lines: Lines, ownAds: number | null): boolean => exact(lines).adRoom >= adsNeeded(lines.price, ownAds) * 10_000;

/** Nothing costs less to buy. */
export const CHEAPEST = 500;

/** The most to pay for the product, down to the 500 below. Null when nothing is that cheap. */
export function maxProductCost(lines: Omit<Lines, 'cost'>, ownAds: number | null): number | null {
  const spare = exact({ ...lines, cost: 0 }).adRoom - adsNeeded(lines.price, ownAds) * 10_000;
  const most = Math.floor(spare / (100 * (lines.resells ? lines.arrives : 100)) / CHEAPEST) * CHEAPEST;
  return most > 0 ? most : null;
}

/** The lowest price that works, up to the next one that ends in 900. Null when a higher price doesn't help. */
export function minPrice(lines: Lines, ownAds: number | null): number | null {
  // Payment services charge a percentage, so what was typed is a share of the price.
  const feeShare = lines.fees / lines.price;
  const at = (price: number) => ({ ...lines, price, fees: Math.round(feeShare * price) });
  const perPeso = (lines.arrives / 100) * (1 - feeShare - TARGET_MARGIN / 100) - (ownAds === null ? AD_SHARE / 100 : 0);
  if (!(perPeso > 0)) return null;
  const fixed = (ownAds ?? 0) - exact({ ...lines, price: 0, fees: 0 }).beforeAds / 10_000;
  const price = Math.ceil((fixed / perPeso - 900) / 1_000) * 1_000 + 900;
  // The fee is rounded to a peso, which can leave the first one a hair short.
  return works(at(price), ownAds) ? price : price + 1_000;
}
