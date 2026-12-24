import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { isLate } from './steps.ts';
import { useOpenOrders } from './useOrders.ts';

/** Beside a way to the orders: how many wait for the person to say what happened. Nothing when there are none, or before it is known. */
export function LateCount() {
  const { t } = useI18n();
  const today = dayOf(new Date());
  const late = (useOpenOrders().data ?? []).filter((order) => isLate(order, today)).length;
  return late > 0 && <>{' '}<span className="count num">{late} <span className="hidden">{t('nav.late')}</span></span></>;
}
