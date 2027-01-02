import { Link } from 'react-router';

import { type Entry, type Kpis, kpis } from '../../supabase/functions/_shared/kpis.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { dayOf, monthSaid, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { Icon } from '../ui/Icon.tsx';
import { AdsPerOrder, Delivered, Margin, PerHour } from './Figures.tsx';
import { stretchBefore } from './period.ts';

/** What to say then. `pending` is how many orders may still arrive. */
export function TooSoon({ pending }: { pending: number }) {
  const { t } = useI18n();
  return pending === 0 ? t('early.none') : t(pending === 1 ? 'early.one' : 'early.other', { n: pending });
}

export function Missing({ figures, ofProduct = false }: { figures: Kpis; ofProduct?: boolean }) {
  const { t } = useI18n();
  return <section className="card"><h2>{t('early.title')}</h2><div className="figures"><Margin figures={figures} /><Delivered figures={figures} />{figures.parts.ads > 0 && <AdsPerOrder figures={figures} />}<PerHour figures={figures} early ofProduct={ofProduct} /></div></section>;
}

/** Said beside what was kept, when some of what arrived has no cost of its product written. With a whole `month`, the link opens its orders. */
export function Uncosted({ n, month }: { n: number; month?: string | undefined }) {
  const { t } = useI18n();
  if (n === 0) return null;
  return <p>{t(n === 1 ? 'num.uncosted.one' : 'num.uncosted.other', { n })} <Link to={address('/ledger/orders', { show: 'done', ...(month !== undefined && { month }) })}>{t('num.uncosted.see')}</Link></p>;
}

/** How a month goes against the one before. A percentage would say little: it explodes when there was almost nothing. */
export function Compared({ month, kept, entries }: { month: string; kept: number; entries: readonly Entry[] }) {
  const { locale, t } = useI18n();
  const today = dayOf(new Date());
  const period = stretchBefore(month, today);
  const names = { month: monthSaid(moveMonth(month, -1), locale) };
  const soFar = month === today.slice(0, 7);
  if (!entries.some(({ day }) => day >= period.from && day <= period.to)) return <p className="muted small">{t(soFar ? 'compare.none.sofar' : 'compare.none', names)}</p>;
  const more = kept - kpis({ entries, orders: [], time: [], period }).kept;
  if (more === 0) return <p>{t(soFar ? 'compare.same.sofar' : 'compare.same', names)}</p>;
  return (
    <p>
      <span className={`chip num ${more > 0 ? 'pos' : 'neg'}`}><Icon name={more > 0 ? 'up' : 'down'} />{formatMoney({ minor: Math.abs(more), currency: 'COP' }, locale)}</span>
      {' '}{t(more > 0 ? (soFar ? 'compare.more.sofar' : 'compare.more') : soFar ? 'compare.less.sofar' : 'compare.less', names)}
    </p>
  );
}
