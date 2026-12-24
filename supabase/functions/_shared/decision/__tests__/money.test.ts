import { expect, test } from 'vitest';

import { adsNeeded, type Lines, maxProductCost, minPrice, perSale, unitEconomics, works } from '../money.ts';

/** The three products of the approved screens: same shipping, and 7 of every 10 orders arrive. */
const sent = { shipping: 14_600, back: 9_000, arrives: 70, resells: true };
const blender: Lines = { ...sent, price: 119_900, cost: 27_000, fees: 4_800 };
const printer: Lines = { ...sent, price: 99_900, cost: 33_000, fees: 4_000 };
const cup: Lines = { ...sent, price: 39_900, cost: 14_000, fees: 1_600 };

test('what an order leaves counts the ones that never arrive', () => {
  expect(unitEconomics(blender)).toEqual({ beforeAds: 44_370, adRoom: 31_780 });
  expect(unitEconomics(printer).beforeAds).toBe(26_730);
  expect(unitEconomics(cup).beforeAds).toBe(-290);
});

test('a delivered sale carries the ones that never arrived, and adds up to its price', () => {
  expect(perSale(printer, adsNeeded(99_900, null))).toEqual({ product: 33_000, shipping: 24_714, fees: 4_000, ads: 35_679, kept: 2_507 });
  expect(perSale(cup, 0)).toMatchObject({ kept: -414 });
  // With nothing said about ads, the most there is for them after the target margin.
  expect(perSale(blender)).toEqual({ product: 27_000, shipping: 24_714, fees: 4_800, ads: 45_401, kept: 17_985 });
  expect(perSale({ ...blender, resells: false }, 0).product).toBe(38_571);
});

test('when what comes back cannot be sold again, its cost is lost too', () => {
  expect(unitEconomics({ ...blender, resells: false }).beforeAds).toBe(36_270);
});

test('it works when ads fit after the target margin', () => {
  expect(adsNeeded(119_900, null)).toBe(29_975);
  expect([blender, printer, cup].map((lines) => works(lines, null))).toEqual([true, false, false]);
  // Someone who already gets orders for 16,000 in ads doesn't need to set aside a quarter of the price.
  expect(works(printer, 16_000)).toBe(true);
  expect(works(printer, 16_241)).toBe(false);
});

test('it says the most to pay for the product', () => {
  expect(maxProductCost(blender, null)).toBe(29_500);
  expect(maxProductCost(printer, null)).toBe(20_500);
  expect(maxProductCost(printer, 20_000)).toBe(27_500);
  expect(maxProductCost({ ...blender, resells: false }, null)).toBe(20_500);
  // Not even as a gift.
  expect(maxProductCost({ ...sent, price: 20_000, fees: 0 }, null)).toBeNull();
});

test('it says the lowest price that works, with fees that grow with it', () => {
  expect(minPrice(printer, null)).toBe(127_900);
  expect(minPrice(printer, 20_000)).toBe(106_900);
  // With 3 of every 10 arriving, a higher price only adds to what is lost.
  expect(minPrice({ ...printer, arrives: 30 }, null)).toBeNull();
});

test('whatever it suggests works when it is tried', () => {
  for (let price = 30_000; price <= 300_000; price += 7_300) {
    for (let arrives = 50; arrives <= 95; arrives += 5) {
      for (const resells of [true, false]) {
        for (const ownAds of [null, 18_333.3]) {
          const lines: Lines = { price, cost: 25_000, fees: Math.round(price * 0.04), shipping: 14_600, back: 9_000, arrives, resells };
          const cost = maxProductCost(lines, ownAds);
          if (cost !== null) expect(works({ ...lines, cost }, ownAds), `cost ${String(cost)} at ${String(price)}`).toBe(true);
          const higher = minPrice(lines, ownAds);
          if (higher !== null) expect(works({ ...lines, price: higher, fees: Math.round((lines.fees / price) * higher) }, ownAds), `price ${String(higher)}`).toBe(true);
        }
      }
    }
  }
});
