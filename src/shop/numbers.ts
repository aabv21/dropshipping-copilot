import { type Locale, REGION } from '../../supabase/functions/_shared/locale.ts';
import type { useI18n } from '../i18n/index.ts';

const MOST = 5;

/** "#1038 y #1039", or the first ones and how many more. */
export function numbersOf(names: readonly string[], { locale, t }: { locale: Locale; t: ReturnType<typeof useI18n>['t'] }): string {
  const shown = names.length > MOST ? names.slice(0, MOST - 1) : names;
  const rest = names.length - shown.length;
  return new Intl.ListFormat(REGION[locale]).format([...shown.map((name) => `#${name}`), ...(rest > 0 ? [t('shop.numbers.more', { n: rest })] : [])]);
}
