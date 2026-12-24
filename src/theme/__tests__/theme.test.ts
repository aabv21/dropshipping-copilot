import { readFileSync } from 'node:fs';

import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import { applyTheme, setTheme, storedTheme, useTheme } from '../theme.ts';

beforeEach(() => {
  localStorage.clear();
  applyTheme('system');
});

test('with no choice made, the page leaves the theme to the device', () => {
  expect(storedTheme()).toBe('system');
  expect(document.documentElement).not.toHaveAttribute('data-theme');
});

test('a choice applies at once and is remembered, and "system" gives it back to the device', () => {
  const { result } = renderHook(() => useTheme());
  act(() => { setTheme('dark'); });
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(result.current).toBe('dark');
  expect(storedTheme()).toBe('dark');
  act(() => { setTheme('system'); });
  expect(document.documentElement).not.toHaveAttribute('data-theme');
});

test('a value nobody could have chosen is ignored', () => {
  localStorage.setItem('theme', 'purple');
  expect(storedTheme()).toBe('system');
});

test('dark looks the same whether the device or the person asked for it', () => {
  const css = readFileSync('src/theme/tokens.css', 'utf8');
  const blocks = [...css.matchAll(/\/\* dark \*\/([^}]*)\}/g)].map(([, body = '']) => body.replace(/\s+/g, ' ').trim());
  expect(blocks).toHaveLength(2);
  expect(blocks[0]).toBe(blocks[1]);
});
