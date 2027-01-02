import { Link } from 'react-router';

import { type Entry, kpis, type Period } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { dayShort, daysName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';

/** What each week left. Every bar opens the entries behind it. */
export function WeeksChart({ weeks, entries, of = {} }: { weeks: readonly Period[]; entries: readonly Entry[]; /** What they are of, when they aren't all. */ of?: { product?: string; campaign?: string } }) {
  const { locale, t } = useI18n();
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  const bars = weeks.map((week) => ({
    week, days: daysName(week, locale), kept: kpis({ entries, orders: [], time: [], period: week }).kept,
    empty: !entries.some(({ day }) => day >= week.from && day <= week.to),
  }));
  const thousands = new Intl.NumberFormat(REGION[locale]);
  const best = Math.max(0, ...bars.map(({ kept }) => kept));
  const worst = Math.min(0, ...bars.map(({ kept }) => kept));
  if (bars.every(({ empty }) => empty)) return null;

  // Both sides on one scale, so a loss looks as big as a profit of the same size.
  const rows = `1.5rem ${String(best)}fr ${String(-worst)}fr 1.5rem 1.5rem`;
  const labelled = new Set([best, worst, bars.at(-1)?.kept].filter((kept) => kept !== 0));
  return (
    <section className="card">
      <h2 id="weeks">{t('weeks.title')}</h2>
      <p className="muted small">{t('weeks.unit')}</p>
      <ol className="weeks" aria-labelledby="weeks">
        {bars.map(({ week, days, kept, empty }) => {
          const said = empty ? t('week.empty') : kept === 0 ? t('week.even') : t(kept > 0 ? 'week.won' : 'week.lost', { amount: pesos(Math.abs(kept)) });
          const bar = <i style={{ height: `${String((kept / (kept > 0 ? best : worst)) * 100)}%` }} data-label={labelled.has(kept) ? thousands.format(Math.round(kept / 1_000)) : undefined} />;
          return (
            <li key={week.from}>
              <Link className="week" style={{ gridTemplateRows: rows }} to={address('/ledger', { week: week.from, ...of })} aria-label={`${dayShort(week.from, locale)}. ${t('week.title', { days })}: ${said}`} data-tip={said}>
                <span className="up">{kept > 0 && bar}</span>
                <span className="down">{kept < 0 && bar}</span>
                <small>{dayShort(week.from, locale)}</small>
              </Link>
            </li>
          );
        })}
      </ol>
      <details>
        <summary>{t('weeks.table')}</summary>
        <table className="parts"><tbody>{bars.map(({ week, days, kept }) => <tr key={week.from}><th scope="row">{days}</th><td className="num">{pesos(kept)}</td></tr>)}</tbody></table>
      </details>
    </section>
  );
}
