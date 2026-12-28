import { capital, dayOf, monthSaid, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';

/** The last twelve months, and the one chosen if it is older. */
export function MonthOptions({ chosen }: { chosen: string }) {
  const { locale } = useI18n();
  const now = dayOf(new Date()).slice(0, 7);
  const months = new Set([...Array.from({ length: 12 }, (_, index) => moveMonth(now, -index)), chosen]);
  return [...months].map((month) => <option key={month} value={month}>{capital(monthSaid(month, locale))}</option>);
}
