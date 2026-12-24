import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import { isIncome } from './lines.ts';
import type { EntryRow } from './useEntries.ts';

/** What an entry adds to the profit or takes from it, in pesos. `old` is for what no longer counts. */
export function Amount({ entry, old = false }: { entry: EntryRow; old?: boolean }) {
  const { locale } = useI18n();
  const income = isIncome(entry);
  const text = `${income ? '+' : ''}${formatMoney({ minor: income ? entry.main_minor : -entry.main_minor, currency: 'COP' }, locale)}`;
  if (old) return <del className="num muted">{text}</del>;
  return income ? <strong className="num pos">{text}</strong> : <span className="num">{text}</span>;
}
