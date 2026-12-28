import { adName } from '../../supabase/functions/_shared/campaign/guide.ts';
import { ENOUGH_ORDERS, isTooSoon, kpis, type OrderState, type Period, productsOf, type TimeEntry } from '../../supabase/functions/_shared/kpis.ts';
import type { I18n, MessageKey } from '../i18n/index.ts';
import { isIncome, linesOf } from '../ledger/lines.ts';
import type { EntryRow } from '../ledger/useEntries.ts';
import type { OrderRow } from '../orders/useOrders.ts';
import type { Cell, Sheet } from './cells.ts';

export type ReportData = { period: Period; entries: readonly EntryRow[]; orders: readonly OrderRow[]; time: readonly TimeEntry[]; names: ReadonlyMap<string, string> };

const pesos = (value: number): Cell => ({ kind: 'pesos', value });
const count = (value: number): Cell => ({ kind: 'count', value });
const day = (value: string | null): Cell => (value === null ? null : { kind: 'day', value });
const column = (title: string, width: number) => ({ title, width });

/** The entries that count, as they are now, oldest first. What was cancelled or corrected adds up to nothing, so it isn't here. */
export const liveEntries = (entries: readonly EntryRow[]) => linesOf(entries).filter(({ cancelled }) => cancelled === undefined).map(({ entry }) => entry).reverse();

/** One row per entry. The pesos have their sign, so adding up the column gives what was left. */
export function entriesSheet({ entries, names }: ReportData, { t }: I18n): Sheet {
  return {
    name: t('tabs.entries'),
    columns: [
      column(t('report.day'), 12), column(t('form.kind'), 26), column(t('num.product'), 32), column(t('form.cop'), 14),
      column(t('form.usd'), 14), column(t('usd.own'), 22), column(t('form.note'), 40),
    ],
    rows: liveEntries(entries).map((entry) => [
      day(entry.day), t(`type.${entry.type}`), names.get(entry.product_id ?? '') ?? '', pesos(isIncome(entry) ? entry.main_minor : -entry.main_minor),
      entry.currency === 'USD' ? { kind: 'dollars', value: entry.amount_minor / 100 } : null, entry.rate === null ? null : { kind: 'decimal', value: entry.rate }, entry.note,
    ]),
  };
}

const STATE: Readonly<Record<OrderState, MessageKey>> = {
  placed: 'sale.state.placed', shipped: 'sale.state.shipped', delivered: 'order.step.delivered', returned: 'order.step.returned', cancelled: 'order.step.cancelled',
};

function ordersSheet({ orders, names }: ReportData, { t }: I18n): Sheet {
  return {
    name: t('tabs.orders'),
    columns: [
      column(t('num.product'), 32), column(t('report.units'), 10), column(t('form.cop'), 14), column(t('report.ad'), 34), column(t('report.state'), 14), column(t('order.step.placed'), 13),
      column(t('order.step.shipped'), 13), column(t('order.step.delivered'), 13), column(t('order.step.returned'), 13), column(t('order.step.cancelled'), 13), column(t('form.note'), 40),
    ],
    rows: orders.toSorted((a, b) => a.placed_on.localeCompare(b.placed_on)).map((order) => [
      names.get(order.product_id) ?? '', count(order.units), pesos(order.amount_minor),
      order.ad_number === null ? '' : adName(names.get(order.product_id) ?? '', order.ad_number), t(STATE[order.state]),
      day(order.placed_on), day(order.shipped_on), day(order.delivered_on), day(order.returned_on), day(order.cancelled_on), order.note,
    ]),
  };
}

function productsSheet({ period, entries, orders, names }: ReportData, { t }: I18n): Sheet {
  return {
    name: t('report.products'),
    columns: [
      column(t('num.product'), 32), column(t('ledger.in'), 14), column(t('ledger.out'), 14), column(t('ledger.kept'), 14), column(t('part.ads'), 14),
      column(t('tabs.orders'), 10), column(t('orders.done.delivered'), 10), column(t('orders.done.returned'), 10),
    ],
    rows: productsOf(period, entries, orders).map(({ id, cameIn, wentOut, kept, parts, placed, delivered, returned }) => [
      id === null ? t('by.none') : names.get(id) ?? t('by.unknown'), pesos(cameIn), pesos(-wentOut), pesos(kept), pesos(-parts.ads), count(placed), count(delivered), count(returned),
    ]),
  };
}

/** The same figures as on screen, each with what it means. One that can't be known yet says so: a zero would be taken for an answer. */
function summarySheet({ period, entries, orders, time }: ReportData, { t }: I18n): Sheet {
  const figures = kpis({ entries, orders, time, period });
  const { parts, margin, deliveryRate, adsPerOrder, breakEvenAds, perAd, daysToDeliver, averageOrder, perHour } = figures;
  const early = isTooSoon(figures);
  const known = (kind: 'pesos' | 'decimal' | 'percent', value: number | null): Cell => (value === null ? t('report.unknown') : { kind, value });
  return {
    name: t('report.summary'),
    columns: [column(t('report.figure'), 32), column(t('report.value'), 26), column(t('report.meaning'), 80)],
    rows: [
      [t('period.from'), day(period.from), null],
      [t('period.to'), day(period.to), null],
      [t('ledger.in'), pesos(figures.cameIn), t('report.in.what')],
      ...(['product', 'shipping', 'fees', 'ads', 'other'] as const).map((part) => [t(`part.${part}`), pesos(-parts[part]), t(`report.${part}.what`)]),
      [t('ledger.kept'), pesos(figures.kept), t('num.kept.what')],
      [t('num.margin'), known('percent', margin), t('report.margin.what')],
      [t('tabs.orders'), count(figures.placed), t('report.placed.what')],
      [t('orders.done.delivered'), count(figures.delivered), t('report.delivered.what')],
      [t('orders.done.returned'), count(figures.returned), t('report.returned.what')],
      [t('num.delivered'), known('percent', deliveryRate === 'too_few' ? null : deliveryRate), t('report.rate.what', { n: ENOUGH_ORDERS })],
      [t('num.ads'), known('pesos', adsPerOrder), t('report.ads.each.what')],
      [t('report.limit'), known('pesos', breakEvenAds !== null && breakEvenAds > 0 ? breakEvenAds : null), t(breakEvenAds !== null && breakEvenAds <= 0 ? 'num.ads.never' : 'num.ads.what')],
      [t('num.perad'), known('decimal', early ? null : perAd), t('report.perad.what')],
      [t('num.days'), known('decimal', daysToDeliver), t('num.days.what')],
      [t('num.average'), known('pesos', averageOrder), t('num.average.what')],
      [t('report.hours'), { kind: 'decimal', value: figures.minutes / 60 }, t('report.hours.what')],
      [t('num.hour'), known('pesos', early ? null : perHour), t('report.hour.what')],
    ],
  };
}

export const fullReport = (data: ReportData, i18n: I18n): Sheet[] => [summarySheet, entriesSheet, ordersSheet, productsSheet].map((sheet) => sheet(data, i18n));
