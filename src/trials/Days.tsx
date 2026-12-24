import type { TestFigures } from '../../supabase/functions/_shared/outcome.ts';
import { dayOf, dayTiny, moveDay, weekdayName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { formatNumber, pesos } from '../market/words.ts';
import { sayOrders } from './words.ts';

const SHOWN = 6;
/** From here on, dots can't be counted at a glance. */
const MANY = 5;

/** What was spent and the orders that came each day: the first days of a test with those to come, or the last ones of a longer one. */
export function Days({ from, days }: { from: string; days: TestFigures['days'] }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const today = dayOf(new Date());
  const last = moveDay(today, 1 - SHOWN);
  const first = last > from ? last : from;
  return (
    <>
      <ol className="days">
        {Array.from({ length: SHOWN }, (_day, index) => moveDay(first, index)).map((day) => {
          const { spent, orders } = days.get(day) ?? { spent: 0, orders: 0 };
          return (
            <li key={day} aria-hidden={day > today} className={day === today ? 'today' : day > today ? 'next' : ''}>
              <span aria-hidden="true">{dayTiny(day, locale)}</span>
              {orders < MANY ? <span className="dots" aria-hidden="true">{Array.from({ length: orders }, (_dot, dot) => <i key={dot} />)}</span> : <b className="num" aria-hidden="true">{orders}</b>}
              {spent > 0 && <b className="num" aria-hidden="true">{t('test.thousands', { n: formatNumber(Math.round(spent / 1_000), i18n) })}</b>}
              <span className="hidden">{t('test.day.said', { day: weekdayName(day, locale), orders: sayOrders(orders, i18n), spent: pesos(spent, i18n) })}</span>
            </li>
          );
        })}
      </ol>
      <p className="muted small">{t('test.days.what')}</p>
    </>
  );
}
