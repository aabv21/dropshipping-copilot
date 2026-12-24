import type { Locale } from '../../supabase/functions/_shared/locale.ts';
import { en } from './en.ts';
import { es } from './es.ts';

export type MessageKey = keyof typeof en;
export type Params = Readonly<Record<string, string | number>>;

export const catalogs: Readonly<Record<Locale, Readonly<Record<MessageKey, string>>>> = { en, es };

export function translate(locale: Locale, key: MessageKey, params: Params = {}): string {
  const values = new Map(Object.entries(params));
  // A function, not a string: a typed "$&" would be read as a replacement pattern.
  return catalogs[locale][key].replace(/\{(\w+)\}/g, (blank, name: string) => String(values.get(name) ?? blank));
}
