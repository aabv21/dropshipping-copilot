import type { ReactNode } from 'react';

import { ENOUGH_ORDERS, type Kpis } from '../../supabase/functions/_shared/kpis.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { durationName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { TimeLink } from '../time/TimeLink.tsx';
import { LimitBar } from '../ui/Ruler.tsx';

function useFormats() {
  const { locale } = useI18n();
  const number = (value: number, options: Intl.NumberFormatOptions) => new Intl.NumberFormat(REGION[locale], options).format(value);
  return {
    pesos: (minor: number) => formatMoney({ minor: Math.round(minor), currency: 'COP' }, locale),
    /** With cents: for what a single peso brings. */
    fine: (amount: number) => number(amount, { style: 'currency', currency: 'COP', minimumFractionDigits: 2, maximumFractionDigits: 2 }),
    percent: (part: number, decimals = 0) => number(part, { style: 'percent', maximumFractionDigits: decimals }),
    decimal: (value: number) => number(value, { maximumFractionDigits: 1 }),
  };
}

/** A figure and what it means. With no value, only what is missing to have it: a zero would be taken for an answer. */
function Figure({ name, value, children }: { name: string; value: string | null; children: ReactNode }) {
  return (
    <div>
      <h3>{name}</h3>
      {value !== null && <p className="num figure">{value}</p>}
      {children}
    </div>
  );
}
const What = ({ children }: { children: ReactNode }) => <p className="muted small">{children}</p>;

export function Margin({ figures: { margin } }: { figures: Kpis }) {
  const { t } = useI18n();
  const { percent } = useFormats();
  return (
    <Figure name={t('num.margin')} value={margin === null ? null : percent(margin, 1)}>
      <What>{margin === null ? t('num.margin.missing') : t(margin < 0 ? 'num.margin.loss' : 'num.margin.what', { n: Math.abs(Math.round(margin * 100)) })}</What>
    </Figure>
  );
}

/** With `of`, the figures are of only that, and what was recorded for the rest of the business isn't in them. */
export type Part = 'product' | 'campaign' | undefined;
interface Shown { figures: Kpis; of?: Part }

/** With `early`, no order has ended yet: what each hour leaves can't be known, only how many there are. */
export function PerHour({ figures: { perHour, minutes }, early = false, of }: Shown & { early?: boolean }) {
  const { locale, t } = useI18n();
  const { pesos } = useFormats();
  return (
    <Figure name={t('num.hour')} value={perHour === null || early ? null : pesos(perHour)}>
      <What>{minutes === 0 ? t(of === undefined ? 'num.hour.missing' : `num.hour.missing.${of}`) : t('num.hour.what', { time: durationName(minutes, locale) })}{early && minutes > 0 && ` ${t('num.first')}`}</What>
      <div className="actions"><TimeLink /></div>
    </Figure>
  );
}

export function AdsPerOrder({ figures: { adsPerOrder, breakEvenAds, parts }, of }: Shown) {
  const { t } = useI18n();
  const { pesos } = useFormats();
  if (parts.ads === 0) return <Figure name={t('num.ads')} value={null}><What>{t(of === undefined ? 'num.ads.zero' : `num.ads.zero.${of}`)}</What></Figure>;
  if (adsPerOrder === null) return <Figure name={t('num.ads')} value={null}><What>{t('num.ads.missing', { amount: pesos(parts.ads) })}</What></Figure>;
  const hasLimit = breakEvenAds !== null && breakEvenAds > 0;
  return (
    <Figure name={t('num.ads')} value={pesos(adsPerOrder)}>
      {hasLimit && <LimitBar value={adsPerOrder} limit={breakEvenAds} label={t('num.ads.limit', { amount: pesos(breakEvenAds) })} />}
      <What>{t(breakEvenAds === null ? 'num.ads.unknown' : hasLimit ? 'num.ads.what' : 'num.ads.never')}</What>
    </Figure>
  );
}

export function Delivered({ figures: { deliveryRate, delivered, returned, finished } }: { figures: Kpis }) {
  const { t } = useI18n();
  const { percent } = useFormats();
  return (
    <Figure name={t('num.delivered')} value={deliveryRate === 'too_few' ? null : percent(deliveryRate)}>
      {finished > 0 && (
        <div className="track thin" aria-hidden="true">
          {delivered > 0 && <span data-part="kept" style={{ flex: `${String(delivered)} 0 0` }} />}
          {returned > 0 && <span data-part="lost" style={{ flex: `${String(returned)} 0 0` }} />}
        </div>
      )}
      <What>
        {deliveryRate !== 'too_few' ? t('num.delivered.what', { delivered, finished, returned })
          : finished === 0 ? t('num.delivered.missing', { n: ENOUGH_ORDERS }) : t('num.delivered.few', { n: ENOUGH_ORDERS, delivered, finished })}
      </What>
    </Figure>
  );
}

export function PerPeso({ figures: { perAd, parts, sales } }: { figures: Kpis }) {
  const { t } = useI18n();
  const { fine, pesos } = useFormats();
  if (perAd === null) return null;
  return <Figure name={t('num.perad')} value={fine(perAd)}><What>{t('num.perad.what', { ads: pesos(parts.ads), sales: pesos(sales) })}</What></Figure>;
}

export function Days({ figures: { daysToDeliver } }: { figures: Kpis }) {
  const { t } = useI18n();
  const { decimal } = useFormats();
  return <Figure name={t('num.days')} value={daysToDeliver === null ? null : decimal(daysToDeliver)}><What>{t(daysToDeliver === null ? 'num.first' : 'num.days.what')}</What></Figure>;
}

export function AverageSale({ figures: { averageOrder } }: { figures: Kpis }) {
  const { t } = useI18n();
  const { pesos } = useFormats();
  return <Figure name={t('num.average')} value={averageOrder === null ? null : pesos(averageOrder)}><What>{t(averageOrder === null ? 'num.first' : 'num.average.what')}</What></Figure>;
}
