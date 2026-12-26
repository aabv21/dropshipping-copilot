import { Link } from 'react-router';

import { stillToClose } from '../../supabase/functions/_shared/outcome.ts';
import { AdAdvice } from '../campaigns/AdAdvice.tsx';
import { useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import { useByMeta } from '../meta/useMeta.ts';
import { Icon } from '../ui/Icon.tsx';
import { LimitBar } from '../ui/Ruler.tsx';
import { LOOK } from './Running.tsx';
import { pageOf, type Tested } from './useTested.ts';
import { sayOrders } from './words.ts';

/** How a test goes, in a word. */
export function HealthChip({ health }: { health: keyof typeof LOOK | 'waiting' }) {
  const { t } = useI18n();
  const { icon, tone } = health === 'waiting' ? { icon: 'truck', tone: '' } as const : LOOK[health];
  return <span className={`chip ${tone}`}><Icon name={icon} />{t(health === 'waiting' ? 'tests.waiting' : health === 'limit' ? 'stop.limit' : `test.${health}`)}</span>;
}

/** A test that isn't over, in a line: how it goes and, while its ads are on, what is spent. `act` adds the way to what it needs today. */
export function TestLine({ tested, act = false }: { tested: Tested; act?: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { test, name, figures, health, phase } = tested;
  const { spent, placed, arrived, back, adsPerOrder } = figures;
  const page = pageOf(test);
  const isRunning = phase === 'running';
  const limit = pesos(test.loss_limit, i18n);
  const left = stillToClose(figures);
  const isByMeta = useByMeta(test.product_id) !== null;
  const label = t(health === 'limit' ? 'stop.now' : health === 'unwritten' ? 'test.unwritten.write' : isByMeta ? 'talk.see.test' : 'tests.note');
  return (
    <li>
      <div className="row">
        <h3><Link to={page}>{name}</Link></h3>
        <HealthChip health={isRunning ? health : 'waiting'} />
      </div>
      {isRunning && <LimitBar value={spent} limit={test.loss_limit} label={t('test.limit', { amount: limit })} />}
      <p className="muted small">
        {isRunning
          ? `${t('tests.spent', { spent: pesos(spent, i18n), limit })} ${adsPerOrder === null ? t('tests.none') : t('stop.each', { orders: sayOrders(placed, i18n), cost: pesos(Math.round(adsPerOrder), i18n) })}`
          : `${t('tests.closed', { n: arrived + back, total: placed })} ${t(left === 1 ? 'tests.missing.one' : 'tests.missing.other', { n: left })}`}
      </p>
      {act && <AdAdvice tested={tested} />}
      {act && isRunning && <div className="actions"><Link className="btn" to={page} aria-label={t('guide.which', { do: label, step: name })}>{label}</Link></div>}
    </li>
  );
}
