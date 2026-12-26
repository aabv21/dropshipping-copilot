import { act, render, screen } from '@testing-library/react';
import { beforeEach, expect, test } from 'vitest';

import { catalogs, resolveLocale, translate, useI18n } from '../index.ts';
import { I18nProvider } from '../I18nProvider.tsx';

beforeEach(() => {
  localStorage.clear();
});

test('Spanish and English have the same messages with the same blanks, and none is empty', () => {
  const blanks = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();
  expect(Object.keys(catalogs.es).sort()).toEqual(Object.keys(catalogs.en).sort());
  for (const [key, text] of Object.entries(catalogs.en)) {
    const spanish = catalogs.es[key as keyof typeof catalogs.en];
    expect({ key, blanks: blanks(spanish) }).toEqual({ key, blanks: blanks(text) });
    expect(text.trim() === '' || spanish.trim() === '').toBe(false);
  }
});

test('the app reads as anyone’s: only the law of the privacy page names a country, or its offices', () => {
  const named = Object.values(catalogs).flatMap((catalog) => Object.entries(catalog).filter(([, text]) => /colombia|invima|m[ée]xic|per[uú]\b|chile/i.test(text)).map(([key]) => key));
  expect([...new Set(named)]).toEqual(['privacy.law']);
});

test('the first supported language of the device wins, and any other opens in Spanish', () => {
  expect(resolveLocale(['en-US', 'es-CO'])).toBe('en');
  expect(resolveLocale(['fr-FR', 'en-GB'])).toBe('en');
  expect(resolveLocale(['fr-FR'])).toBe('es');
  expect(resolveLocale([])).toBe('es');
});

test('a blank is filled with its value, and a value that looks like a pattern stays as typed', () => {
  expect(translate('es', 'offline.since', { when: '$& {when}' })).toContain('$& {when}');
});

test('choosing a language applies at once, marks the page and survives a reload', () => {
  let choose: (locale: 'es' | 'en') => void = () => undefined;
  function Probe() {
    const { t, setLocale } = useI18n();
    choose = setLocale;
    return <p>{t('nav.home')}</p>;
  }
  const first = render(<I18nProvider><Probe /></I18nProvider>);
  act(() => { choose('es'); });
  expect(screen.getByText('Inicio')).toBeVisible();
  act(() => { choose('en'); });
  expect(screen.getByText('Home')).toBeVisible();
  expect(document.documentElement.lang).toBe('en');
  first.unmount();
  render(<I18nProvider><Probe /></I18nProvider>);
  expect(screen.getByText('Home')).toBeVisible();
});
