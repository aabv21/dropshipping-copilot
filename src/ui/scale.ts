/** Fewer marks than this and an amount can't be read off them. */
const MARKS = 6;

/** What each mark of a ruler is worth: 1, 2 or 5 and zeros, the largest that still gives enough marks. Zero when there is nothing to measure. */
export function stepOf(total: number): number {
  if (total <= 0) return 0;
  const most = total / MARKS;
  const zeros = 10 ** Math.floor(Math.log10(most));
  return Math.max(1, zeros * ([5, 2].find((digit) => digit * zeros <= most) ?? 1));
}
