import type { Order } from '../../supabase/functions/_shared/kpis.ts';
import { dayName, dayOf, daysOf, monthSaid, moveDay, weekdayLetter, weekdayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';

/** From here on, dots can't be counted at a glance. */
const MANY = 5;

/** The orders placed on each day of a month, a dot for each one. With none, nothing: an empty month says no more than its absence. */
export function OrderCalendar({ month, orders }: { month: string; orders: readonly Order[] }) {
  const { locale, t } = useI18n();
  const { from, to } = daysOf(month);
  const today = dayOf(new Date());
  const placed = orders.filter(({ state, placed_on }) => state !== 'cancelled' && placed_on >= from && placed_on <= to);
  if (placed.length === 0) return null;
  const count = (day: string) => placed.filter(({ placed_on }) => placed_on === day).length;
  const days = Array.from({ length: Number(to.slice(-2)) }, (_day, index) => moveDay(from, index)).map((day) => ({ day, n: count(day) }));
  return (
    <section className="card">
      <h2>{t('cal.title')}</h2>
      <p>{t(placed.length === 1 ? 'cal.total.one' : 'cal.total.other', { n: placed.length, when: t('when.month', { month: monthSaid(month, locale) }) })}</p>
      <div className="week-days" aria-hidden="true">{[0, 1, 2, 3, 4, 5, 6].map((index) => <span key={index}>{weekdayLetter(index, locale)}</span>)}</div>
      <ol className="month">
        {days.map(({ day, n }, index) => (
          <li key={day} aria-hidden={n === 0} className={day === today ? 'today' : ''} style={index === 0 ? { gridColumnStart: weekdayOf(day) + 1 } : undefined}>
            <span aria-hidden="true">{Number(day.slice(-2))}</span>
            {n > 0 && (
              <>
                {n < MANY ? <span className="dots" aria-hidden="true">{Array.from({ length: n }, (_dot, dot) => <i key={dot} />)}</span> : <b className="num" aria-hidden="true">{n}</b>}
                <span className="hidden">{t(n === 1 ? 'cal.day.one' : 'cal.day.other', { day: dayName(day, locale), n })}</span>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}
