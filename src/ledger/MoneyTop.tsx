import type { ReactNode } from 'react';
import { Link, NavLink } from 'react-router';

import { capital, dayOf, monthName, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { LateCount } from '../orders/LateCount.tsx';
import { Icon } from '../ui/Icon.tsx';

export function RecordLink({ to }: { to: string }) {
  const { t } = useI18n();
  return <Link className="btn primary" to={to} preventScrollReset><Icon name="plus" />{t('ledger.add')}</Link>;
}

/** The two ways to write something down in Money: many at once from a file, or one by hand. */
export function RecordLinks({ to }: { to: string }) {
  const { t } = useI18n();
  return <div className="actions"><Link className="btn quiet" to="/ledger/import">{t('import.title')}</Link><RecordLink to={to} /></div>;
}

/** The title and the parts of Money, the same on each of them. Inside goes the main thing to do in one. */
export function MoneyTop({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <header className="top">
        <h1>{t('nav.money')}</h1>
        {children}
      </header>
      <nav className="tabs" aria-label={t('nav.money')}>
        <NavLink to="/ledger" end>{t('tabs.entries')}</NavLink>
        <NavLink to="/ledger/orders">{t('tabs.orders')}<LateCount /></NavLink>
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
