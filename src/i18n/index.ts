import { createContext, useContext } from 'react';

import type { Locale } from '../../supabase/functions/_shared/locale.ts';
import { type MessageKey, type Params, translate } from './translate.ts';

export type { Locale } from '../../supabase/functions/_shared/locale.ts';
export { catalogs, translate } from './translate.ts';
export type { MessageKey, Params } from './translate.ts';

export const isLocale = (text: string | null | undefined): text is Locale => text === 'es' || text === 'en';

/** The first supported language of the device (`en-US` counts as `en`), else Spanish. */
export function resolveLocale(languageTags: readonly string[]): Locale {
  return languageTags.map((tag) => tag.split('-')[0]?.toLowerCase()).find(isLocale) ?? 'es';
}

export interface I18n {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: MessageKey, params?: Params) => string;
}

export const I18nContext = createContext<I18n>({
  locale: 'es',
  setLocale: () => undefined,
  t: (key, params) => translate('es', key, params),
});

export const useI18n = (): I18n => useContext(I18nContext);
