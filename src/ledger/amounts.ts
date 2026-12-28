import { type Currency, formatMoney } from '../../supabase/functions/_shared/money.ts';
import type { I18n } from '../i18n/index.ts';

/** Only the number, to be edited. */
export const digits = (text: string) => text.replace(/^\D+/, '');

/** Why an amount wasn't understood. "1.5" is the usual shortcut for thousands or for millions, and guessing would be off by a thousand. */
export function amountProblem(text: string, currency: Currency, { locale, t }: I18n): string {
  if (currency === 'USD') return t('form.amount.usd');
  const [, whole, part] = /^\D*(\d{1,3})[.,](\d{1,2})$/.exec(text.trim()) ?? [];
  if (whole === undefined || part === undefined) return t('budget.amount');
  const thousands = Math.round(Number(`${whole}.${part}`) * 1_000);
  const pesos = (minor: number) => formatMoney({ minor, currency }, locale);
  return t('form.amount.unclear', { low: pesos(thousands), high: pesos(thousands * 1_000), example: digits(pesos(thousands)) });
}
