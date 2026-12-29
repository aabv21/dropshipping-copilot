import { daysBetween } from '../../supabase/functions/_shared/days.ts';
import type { TestFigures } from '../../supabase/functions/_shared/outcome.ts';
import { dayOf, dayTiny, moveDay, weekdayName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { formatNumber, pesos } from '../market/words.ts';
import { sayOrders } from './words.ts';

/** A row of them. A test that just began shows the days to come too. */
const ROW = 6;
/** Of a test that went on for longer, the last ones. */
const MOST = 30;
/** From here on, dots can't be counted at a glance. */
const MANY = 5;

/** What was spent and the orders that came on each day of the test. */
export function Days({ from, days, unwritten, pending }: { from: string } & Pick<TestFigures, 'days' | 'unwritten' | 'pending'>) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const today = dayOf(new Date());
  const earliest = moveDay(today, 1 - MOST);
  const first = earliest > from ? earliest : from;
  return (
    <>
      <ol className="days">
        {Array.from({ length: Math.max(ROW, daysBetween(first, today) + 1) }, (_day, index) => moveDay(first, index)).map((day) => {
          const { spent, orders } = days.get(day) ?? { spent: 0, orders: 0 };
          // Forgotten more often than free, or not closed by Meta yet, so it isn't said to be zero.
          const isWritten = spent > 0 || (day !== today && !unwritten.includes(day) && !pending.has(day));
          return (
            <li key={day} aria-hidden={day > today} className={day === today ? 'today' : day > today ? 'next' : ''}>
              <span aria-hidden="true">{dayTiny(day, locale)}</span>
              {orders < MANY ? <span className="dots" aria-hidden="true">{Array.from({ length: orders }, (_dot, dot) => <i key={dot} />)}</span> : <b className="num" aria-hidden="true">{orders}</b>}
              {spent > 0 && <b className="num" aria-hidden="true">{t('test.thousands', { n: formatNumber(Math.round(spent / 1_000), i18n) })}</b>}
              <span className="hidden">{t(isWritten ? 'test.day.said' : 'test.day.unwritten', { day: weekdayName(day, locale), orders: sayOrders(orders, i18n), spent: pesos(spent, i18n) })}</span>
            </li>
          );
        })}
      </ol>
      <p className="muted small">{t('test.days.what')}</p>
    </>
  );
}
