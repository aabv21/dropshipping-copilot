import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { kpis } from '../../supabase/functions/_shared/kpis.ts';
import { type EntryGroup, GROUP } from '../../supabase/functions/_shared/ledger.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { capital, dayName, dayOf, daysOf, monthName, moveDay, moveMonth, weekdayName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon, type IconName } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Amount } from './Amount.tsx';
import { EntryForm } from './EntryForm.tsx';
import { dollarsText, EntrySheet } from './EntrySheet.tsx';
import { isIncome, type Line, linesOf } from './lines.ts';
import { type EntryRow, useEntries } from './useEntries.ts';

const ICONS: Record<EntryGroup, IconName> = { income: 'money', product: 'box', shipping: 'truck', fees: 'money', ads: 'chart', other: 'money' };
const SHOWN = ['all', 'in', 'out'] as const;
const MONTH = /^20\d\d-(?:0[1-9]|1[0-2])$/;

/** The panels and the month are part of the address, so the back button of a phone closes them and a link can open them. */
function address(month: string, open?: string): string {
  const params = new URLSearchParams({ ...(month !== dayOf(new Date()).slice(0, 7) && { month }), ...(open !== undefined && { open }) });
  return params.size === 0 ? '/ledger' : `/ledger?${params.toString()}`;
}

function EntryItem({ line: { entry, before, cancelled }, product, to }: { line: Line; product: string | undefined; to: string }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const on = (moment: string) => dayName(dayOf(moment), locale);
  const previous = before.at(-1);
  const dollars = dollarsText(entry, i18n);
  return (
    <li className="entry">
      <Icon name={ICONS[GROUP[entry.type]]} />
      <div>
        <Link to={to} preventScrollReset><strong>{t(`type.${entry.type}`)}</strong></Link>
        <div className="muted small">
          {product !== undefined && <p>{product}</p>}
          {entry.note !== null && <p className="long">{entry.note}</p>}
          {dollars !== null && <p>{dollars}</p>}
          {cancelled !== undefined && <p>{t('entry.cancelled', { day: on(cancelled.created_at) })}</p>}
          {cancelled === undefined && entry.replaces !== null && (previous !== undefined && previous.amount_minor !== entry.amount_minor
            ? <p>{t('entry.corrected', { before: formatMoney({ minor: previous.amount_minor, currency: previous.currency }, locale), day: on(entry.created_at) })}</p>
            : <p>{t('entry.changed', { day: on(entry.created_at) })}</p>)}
        </div>
      </div>
      <p className="amounts">
        {previous !== undefined && previous.main_minor !== entry.main_minor && <Amount entry={previous} old />}
        <Amount entry={entry} old={cancelled !== undefined} />
      </p>
    </li>
  );
}

function Summary({ month, entries }: { month: string; entries: readonly EntryRow[] }) {
  const { locale, t } = useI18n();
  const { cameIn, wentOut, kept } = kpis({ entries, orders: [], time: [], period: daysOf(month) });
  const pesos = (minor: number) => <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>;
  const now = dayOf(new Date()).slice(0, 7);
  const name = (other: string) => capital(monthName(other, locale));
  return (
    <section className="card summary">
      <h2>{name(month)}</h2>
      <table className="parts">
        <tbody>
          <tr><th scope="row">{t('ledger.in')}</th><td>{pesos(cameIn)}</td></tr>
          <tr><th scope="row">{t('ledger.out')}</th><td>{pesos(-wentOut)}</td></tr>
          <tr><th scope="row"><strong>{t('ledger.kept')}</strong></th><td><strong className={kept < 0 ? 'neg' : ''}>{pesos(kept)}</strong></td></tr>
        </tbody>
      </table>
      <nav className="actions" aria-label={t('ledger.months')}>
        <Link className="btn quiet" to={address(moveMonth(month, -1))}>{name(moveMonth(month, -1))}</Link>
        {month < now && <Link className="btn quiet" to={address(moveMonth(month, 1))}>{name(moveMonth(month, 1))}</Link>}
      </nav>
    </section>
  );
}

export function LedgerScreen() {
  const { locale, t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [shown, setShown] = useState<(typeof SHOWN)[number]>('all');
  const today = dayOf(new Date());
  const asked = params.get('month') ?? '';
  const month = MONTH.test(asked) && asked < today ? asked : today.slice(0, 7);
  const open = params.get('open');
  const query = useEntries(month);
  const { data: products = [] } = useProducts();
  const productNames = new Map(products.map(({ id, name }) => [id, name]));
  const productOf = ({ product_id: id }: EntryRow) => (id === null ? undefined : productNames.get(id));

  const goTo = (to: string) => { void navigate(address(to), { replace: true, preventScrollReset: true }); };
  const close = () => { goTo(month); };
  const saved = (day: string) => { goTo(day.slice(0, 7)); };
  const all = linesOf(query.data ?? []);
  const lines = all.filter(({ replaced }) => !replaced);
  const visible = lines.filter(({ entry }) => shown === 'all' || isIncome(entry) === (shown === 'in'));
  const days = [...new Set(visible.map(({ entry }) => entry.day))];
  const heading = (day: string) => (day === today ? t('day.today', { day: dayName(day, locale) })
    : day === moveDay(today, -1) ? t('day.yesterday', { day: dayName(day, locale) }) : capital(weekdayName(day, locale)));
  // Even one replaced from another device in the meantime: closing its panel would hide why it can't be corrected.
  const opened = all.find(({ entry }) => entry.id === open);

  return (
    <>
      <header className="top">
        <h1>{t('nav.money')}</h1>
        <Link className="btn primary" to={address(month, 'new')} preventScrollReset><Icon name="plus" />{t('ledger.add')}</Link>
      </header>
      <DataNotice query={query} />
      {query.data !== undefined && (
        <div className="ledger">
          <Summary month={month} entries={query.data} />
          <div className="days">
            <div className="pick" role="radiogroup" aria-label={t('ledger.show')}>
              {SHOWN.map((option) => (
                <label key={option}><input type="radio" name="shown" checked={shown === option} onChange={() => { setShown(option); }} />{t(`ledger.show.${option}`)}</label>
              ))}
            </div>
            {days.length === 0 && <p>{t(lines.length === 0 ? 'ledger.empty' : 'ledger.empty.shown', { month: monthName(month, locale) })}</p>}
            {days.map((day) => (
              <section className="card" key={day}>
                <h2>{heading(day)}</h2>
                <ul className="list">
                  {visible.filter(({ entry }) => entry.day === day)
                    .map((line) => <EntryItem key={line.entry.id} line={line} product={productOf(line.entry)} to={address(month, line.entry.id)} />)}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
      {open === 'new' && <Sheet title={t('form.title')} onClose={close}><EntryForm onSaved={saved} /></Sheet>}
      {opened !== undefined && <EntrySheet key={opened.entry.id} line={opened} product={productOf(opened.entry)} onClose={close} onSaved={saved} />}
    </>
  );
}
