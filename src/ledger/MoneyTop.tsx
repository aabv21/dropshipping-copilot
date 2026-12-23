import { Link, NavLink } from 'react-router';

import { capital, dayOf, monthName, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';

/** The title and the parts of Money, the same on each of them. */
export function MoneyTop({ record }: { record: string }) {
  const { t } = useI18n();
  return (
    <>
      <header className="top">
        <h1>{t('nav.money')}</h1>
        <Link className="btn primary" to={record} preventScrollReset><Icon name="plus" />{t('ledger.add')}</Link>
      </header>
      <nav className="tabs" aria-label={t('nav.money')}>
        <NavLink to="/ledger" end>{t('tabs.entries')}</NavLink>
        <NavLink to="/ledger/orders">{t('tabs.orders')}</NavLink>
        <NavLink to="/ledger/numbers">{t('tabs.numbers')}</NavLink>
      </nav>
    </>
  );
}

/** The month before, and the one after if it has begun. */
export function MonthLinks({ month, to }: { month: string; to: (month: string) => string }) {
  const { locale, t } = useI18n();
  const link = (other: string) => <Link className="btn quiet" to={to(other)}>{capital(monthName(other, locale))}</Link>;
  return (
    <nav className="actions" aria-label={t('ledger.months')}>
      {link(moveMonth(month, -1))}
      {month < dayOf(new Date()).slice(0, 7) && link(moveMonth(month, 1))}
    </nav>
  );
}
