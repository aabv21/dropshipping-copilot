import { act, renderHook } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import { PALETTE, THEME } from '../theme.ts';

beforeEach(() => {
  localStorage.clear();
  THEME.apply('system');
  PALETTE.apply('blue');
});

test('with no choice made, the theme is left to the device and the color is the app\'s own', () => {
  expect(THEME.stored()).toBe('system');
  expect(PALETTE.stored()).toBe('blue');
  expect(document.documentElement).not.toHaveAttribute('data-theme');
  expect(document.documentElement).not.toHaveAttribute('data-palette');
});

test('a theme applies at once and is remembered, and "system" gives it back to the device', () => {
  const { result } = renderHook(() => THEME.useValue());
  act(() => { THEME.set('dark'); });
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(result.current).toBe('dark');
  expect(THEME.stored()).toBe('dark');
  act(() => { THEME.set('system'); });
  expect(document.documentElement).not.toHaveAttribute('data-theme');
});

test('a color applies at once and is remembered, without touching the theme', () => {
  const { result } = renderHook(() => PALETTE.useValue());
  act(() => { THEME.set('dark'); PALETTE.set('violet'); });
  expect(document.documentElement).toHaveAttribute('data-palette', 'violet');
  expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  expect(result.current).toBe('violet');
  expect(PALETTE.stored()).toBe('violet');
});

test('a value nobody could have chosen is ignored', () => {
  localStorage.setItem('theme', 'purple');
  localStorage.setItem('palette', 'dark');
  expect(THEME.stored()).toBe('system');
  expect(PALETTE.stored()).toBe('blue');
});
