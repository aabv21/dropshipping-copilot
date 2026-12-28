import { readFileSync } from 'node:fs';

import { expect, test } from 'vitest';

import { PALETTE } from '../theme.ts';

const css = readFileSync('src/theme/tokens.css', 'utf8');

/** The colors declared under a selector, in light and in dark. */
function colorsOf(selector: string) {
  const start = css.indexOf(selector);
  if (start === -1) throw new Error(`no ${selector} in tokens.css`);
  const block = css.slice(start, css.indexOf('}', start));
  const pairs = [...block.matchAll(/--(\w+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(([, name = '', light = '', dark = '']) => ({ name, light, dark }));
  const pick = (theme: 'light' | 'dark') => Object.fromEntries(pairs.map((pair) => [pair.name, pair[theme]]));
  return { light: pick('light'), dark: pick('dark') };
}

/** How far apart two colors are, as WCAG 2 measures it: 1 is the same, 21 is black on white. */
function contrast(a: string, b: string): number {
  const luminance = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
    .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
    .reduce((sum, channel, index) => sum + channel * ([0.2126, 0.7152, 0.0722][index] ?? 0), 0);
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

const RULES: readonly (readonly [front: string, back: string, least: number])[] = [
  ...['text', 'textMuted', 'positive', 'warning', 'danger'].flatMap((name) => [[name, 'bg', 4.5], [name, 'surface', 4.5]] as const),
  ['onPrimary', 'primary', 4.5], ['onAccent', 'accent', 4.5], ['border', 'surface', 1.2], ['accent', 'surface', 3],
  // The lighter tones are never the only sign of something: each has its name and amount in text, on it or beside it.
  ...['chart1', 'chart2', 'chart3', 'chart4', 'chart5'].map((name) => ['text', name, 4.5] as const),
];

test.each(PALETTE.options.flatMap((name) => [[name, 'light'], [name, 'dark']] as const))('everything can be read in %s, %s', (name, theme) => {
  const colors: Record<string, string> = { ...colorsOf(':root {')[theme], ...colorsOf(`[data-palette='${name}'] {`)[theme] };
  const weak = RULES.map(([front, back, least]) => ({ pair: `${front} on ${back}`, least, is: contrast(colors[front] ?? '', colors[back] ?? '') })).filter(({ least, is }) => !(is >= least));
  expect(weak).toEqual([]);
});
