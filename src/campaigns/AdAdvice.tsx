import { Link } from 'react-router';

import { adviceOf } from '../../supabase/functions/_shared/campaign/compare.ts';
import { useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import type { Tested } from '../trials/useTested.ts';
import { sayOrders } from '../trials/words.ts';

/** On the screens of the test: which of its ads to turn off or on again, and the way to them. Nothing when the whole test already has to stop. */
export function AdAdvice({ tested: { test, ads, health, phase } }: { tested: Tested }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { stop, again, isOver } = adviceOf(ads ?? []);
  if (stop.length + again.length === 0 || phase !== 'running' || health === 'limit' || health === 'bad') return null;
  return (
    <div className="aside said">
      {isOver ? <p>{t('went.over.why')}</p>
        : stop.map(({ number, angle, spent, orders }) => <p key={number}>{t(orders === 0 ? 'went.off.short.none' : 'went.off.short', { ad: t(`camp.angle.${angle}`), spent: pesos(spent, i18n), orders: sayOrders(orders, i18n) })}</p>)}
      {again.map(({ number, angle, spent, orders }) => <p key={number}>{t('went.again.short', { ad: t(`camp.angle.${angle}`), spent: pesos(spent, i18n), orders: sayOrders(orders, i18n) })}</p>)}
      <div className="actions"><Link className="btn" to={`/radar/${test.product_id}/results`}>{t('went.see')}</Link></div>
    </div>
  );
}
