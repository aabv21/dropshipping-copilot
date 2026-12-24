import { useState } from 'react';

import type { Period } from '../../supabase/functions/_shared/kpis.ts';
import { usePremium } from '../account/usePremium.ts';
import { useI18n } from '../i18n/index.ts';
import { isPeriod } from '../ledger/place.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { saveFile } from '../lib/saveFile.ts';
import { useOrders } from '../orders/useOrders.ts';
import { useProducts } from '../products/useProducts.ts';
import { useTime } from '../time/useTime.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { toCsv } from './csv.ts';
import { entriesSheet, fullReport, liveEntries, type ReportData } from './report.ts';
import { toXlsx } from './xlsx.ts';

type Format = 'csv' | 'xlsx';

/** What the file will have, and the button that makes it. Nothing leaves the device: it is made here, from what is on screen. */
function Contents({ period, format }: { period: Period; format: Format }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const [entries, orders, time, products] = [useEntries(period), useOrders(period), useTime(period), useProducts()];
  const [saved, setSaved] = useState<string | null>(null);
  const queries = [entries, orders, time, products];
  if (entries.data === undefined || orders.data === undefined || time.data === undefined || products.data === undefined) {
    return <DataNotice query={queries.find(({ data }) => data === undefined) ?? entries} />;
  }
  const data: ReportData = { period, entries: entries.data, orders: orders.data, time: time.data, names: new Map(products.data.map(({ id, name }) => [id, name])) };
  const counts = { entries: liveEntries(data.entries).length, orders: data.orders.length };
  // A file can't correct itself a moment later, as the screen does. When the first try fails, what there is goes with its date.
  const renewing = queries.some(({ fetchStatus, failureCount }) => fetchStatus === 'fetching' && failureCount === 0);
  if (!renewing && counts.entries === 0 && counts.orders === 0) return <p>{t('report.empty')}</p>;
  const save = () => {
    if (renewing) return;
    const name = `dropshipping-copilot-${period.from}-${period.to}.${format}`;
    saveFile(name, format === 'csv' ? new Blob([toCsv(entriesSheet(data, i18n), locale)], { type: 'text/csv;charset=utf-8' })
      : new Blob([toXlsx(fullReport(data, i18n))], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    setSaved(name);
  };
  return (
    <>
      <DataNotice query={queries.find(({ isError }) => isError) ?? queries.find(({ isFetching }) => isFetching) ?? entries} />
      <p>{renewing ? t('report.renewing') : t('report.count', {
        entries: t(counts.entries === 1 ? 'report.entries.one' : 'report.entries.other', { n: counts.entries }),
        orders: t(counts.orders === 1 ? 'report.orders.one' : 'report.orders.other', { n: counts.orders }),
      })}</p>
      <div className="actions"><button type="button" className="btn primary" aria-disabled={renewing} onClick={save}><Icon name="down" />{t('report.go')}</button></div>
      {saved !== null && <p role="status" className="long">{t('report.done', { name: saved })}</p>}
    </>
  );
}

/** Takes the entries of some days, or everything about them, to a spreadsheet. */
export function ReportSheet({ start, onClose }: { start: Period; onClose: () => void }) {
  const { t } = useI18n();
  const { data: isPremium = false } = usePremium();
  const [period, setPeriod] = useState(start);
  const [format, setFormat] = useState<Format>('csv');
  return (
    <Sheet title={t('report.title')} onClose={onClose}>
      <div className="pair">
        {(['from', 'to'] as const).map((end) => (
          <Field key={end} label={t(`period.${end}`)} type="date" value={period[end]} onChange={({ target }) => { setPeriod({ ...period, [end]: target.value }); }} />
        ))}
      </div>
      <fieldset>
        <legend>{t('report.format')}</legend>
        <div className="choices">
          {(['csv', 'xlsx'] as const).map((option) => (
            <label key={option} className="choice">
              <input type="radio" name="format" checked={format === option} disabled={option === 'xlsx' && !isPremium} onChange={() => { setFormat(option); }} />
              <span>
                <strong>{t(`report.${option}`)}</strong>
                <span className="muted small">{t(`report.${option}.what`)}</span>
                {option === 'xlsx' && !isPremium && <span className="tag"><Icon name="star" />{t('report.premium')}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {isPeriod(period) ? <Contents key={`${period.from} ${period.to} ${format}`} period={period} format={format} /> : <p className="neg" role="alert">{t('period.wrong')}</p>}
    </Sheet>
  );
}
