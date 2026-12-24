import { useState } from 'react';
import { Link } from 'react-router';

import { formatMoney, formatRate } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type I18n, type MessageKey, useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { Amount } from './Amount.tsx';
import { EntryForm } from './EntryForm.tsx';
import type { Line } from './lines.ts';
import { address } from './place.ts';
import { type EntryRow, useWriteEntry } from './useEntries.ts';

/** The dollars behind an amount and the rate they were turned into pesos at. */
export const dollarsText = ({ amount_minor: minor, currency, rate, rate_day: day, rate_source: source }: EntryRow, { locale, t }: I18n) => (rate === null || day === null ? null
  : t(source === 'own' ? 'entry.rate.own' : 'entry.rate.official', { dollars: formatMoney({ minor, currency }, locale), rate: formatRate(rate, locale), day: dayName(day, locale) }));

function History({ line: { entry, before, cancelled } }: { line: Line }) {
  const { locale, t } = useI18n();
  const on = (moment: string) => ({ day: dayName(dayOf(moment), locale) });
  const versions = [...before, entry];
  return (
    <>
      <h3 id="history">{t('entry.history')}</h3>
      <ul className="list" aria-labelledby="history">
        {versions.map((version, index) => (
          <li key={version.id}>
            <div className="row">
              <p>{t(version.replaces === null ? 'entry.recorded' : 'entry.corrected.on', on(version.created_at))}</p>
              <Amount entry={version} old={index < versions.length - 1 || cancelled !== undefined} />
            </div>
          </li>
        ))}
        {cancelled !== undefined && <li><p>{t('entry.cancelled.on', on(cancelled.created_at))}</p></li>}
      </ul>
    </>
  );
}

function Actions({ entry, onCorrect, onDone }: { entry: EntryRow; onCorrect: () => void; onDone: () => void }) {
  const { t } = useI18n();
  const write = useWriteEntry();
  const { busy, error, run } = useTask<MessageKey>();
  const [asking, setAsking] = useState(false);
  const cancel = () => {
    void run(async () => {
      const failure = await write(null, entry.id);
      if (failure === null) onDone();
      return failure;
    });
  };
  return (
    <>
      {asking && <p>{t('entry.cancel.what')}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      {asking ? (
        <div className="actions">
          <button type="button" className="btn danger" aria-disabled={busy} onClick={cancel}>{t('entry.cancel.yes')}</button>
          <button type="button" className="btn" autoFocus onClick={() => { setAsking(false); }}>{t('entry.cancel.no')}</button>
        </div>
      ) : (
        <div className="actions">
          <button type="button" className="btn primary" onClick={onCorrect}><Icon name="edit" />{t('entry.correct')}</button>
          <button type="button" className="btn danger" onClick={() => { setAsking(true); }}>{t('entry.cancel')}</button>
        </div>
      )}
    </>
  );
}

/** One entry: what it says, what it said before, and the ways to fix it. */
export function EntrySheet({ line, product, onClose, onSaved }: { line: Line; product: string | undefined; onClose: () => void; onSaved: (day: string) => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const [correcting, setCorrecting] = useState(false);
  const { entry, cancelled } = line;
  // The same panel, with other contents: closing one to open another would give the focus back to the page.
  if (correcting) return <Sheet title={t('entry.correct')} onClose={onClose}><EntryForm corrects={entry} onSaved={onSaved} /></Sheet>;
  const facts = [
    [t('form.day'), dayName(entry.day, locale)], [t('entry.product'), product], [t('entry.dollars'), dollarsText(entry, i18n)], [t('form.note'), entry.note],
  ].filter((fact): fact is [string, string] => typeof fact[1] === 'string');
  // What an order wrote is right for as long as the order says so.
  const ofOrder = entry.order_id !== null && (entry.type === 'sale' || entry.type === 'refund');
  return (
    <Sheet title={t(`type.${entry.type}`)} onClose={onClose}>
      <p className="hero"><Amount entry={entry} old={cancelled !== undefined} /></p>
      <table className="parts"><tbody>{facts.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody></table>
      <History line={line} />
      {ofOrder && <p className="muted">{t('entry.of.order')}</p>}
      {entry.order_id !== null && <div className="actions"><Link className="btn" to={address('/ledger/orders', { open: entry.order_id })}>{t('entry.see.order')}</Link></div>}
      {!ofOrder && cancelled === undefined && <Actions entry={entry} onCorrect={() => { setCorrecting(true); }} onDone={onClose} />}
    </Sheet>
  );
}
