/**
 * A total shared by what each part weighs, in whole pesos. What is rounded is the sum so far, not each part: that way they always add
 * up to the total, and no part has to carry what the others left.
 */
export function split(total: number, weights: readonly number[]): number[] {
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  let [weighed, given] = [0, 0];
  return weights.map((weight) => {
    weighed += all === 0 ? 1 / weights.length : weight / all;
    const part = Math.round(total * Math.min(weighed, 1)) - given;
    given += part;
    return part;
  });
}
