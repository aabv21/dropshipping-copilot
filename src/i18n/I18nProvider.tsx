import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { type I18n, I18nContext, isLocale, resolveLocale, translate } from './index.ts';

const KEY = 'locale';

function firstLocale() {
  const stored = localStorage.getItem(KEY);
  return isLocale(stored) ? stored : resolveLocale(navigator.languages);
}

export function I18nProvider({ children }: { children: ReactNode }) {
  const [locale, setLocale] = useState(firstLocale);

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const value = useMemo<I18n>(() => ({
    locale,
    setLocale: (next) => {
      localStorage.setItem(KEY, next);
      setLocale(next);
    },
    t: (key, params) => translate(locale, key, params),
  }), [locale]);

  return <I18nContext value={value}>{children}</I18nContext>;
}
