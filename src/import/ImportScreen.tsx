import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { useI18n } from '../i18n/index.ts';
import { Ask } from '../market/CheckForm.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import type { ImportKind } from './columns.ts';
import { ColumnsForm, type Understood } from './ColumnsForm.tsx';
import { isShopify, shopSales } from './shopify.ts';
import { MOST_MB, MOST_ROWS, readFile, type ReadProblem } from './readFile.ts';
import { Review } from './Review.tsx';
import type { Table } from './table.ts';
import type { Brought } from './useBring.ts';

/** `n` is another one each time a file is chosen, so nothing said about the last one stays. */
interface Opened { n: number; name: string; table: Table }

/** Many orders or expenses at once, from a report of where the person sells. The file never leaves the device. */
export function ImportScreen() {
  const { locale, t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { busy, error, run } = useTask<ReadProblem>();
  const [kind, setKind] = useState<ImportKind>(params.get('what') === 'ads' ? 'ads' : 'orders');
  const [file, setFile] = useState<Opened | null>(null);
  const [understood, setUnderstood] = useState<Understood | null>(null);
  const [brought, setBrought] = useState<Brought | null>(null);
  const [isHow, setIsHow] = useState(params.get('how') === 'shop');

  const rows = new Intl.NumberFormat(REGION[locale], { useGrouping: 'always' }).format(MOST_ROWS);
  const take = (chosen: File) => {
    void run(async () => {
      const table = await readFile(chosen);
      setUnderstood(null);
      setBrought(null);
      setIsHow(false);
      setFile((before) => ('error' in table ? null : { n: (before?.n ?? 0) + 1, name: chosen.name, table }));
      return 'error' in table ? table.error : null;
    });
  };
  const again = () => { setFile(null); setUnderstood(null); setBrought(null); };
  const picker = (label: 'import.choose' | 'import.choose.other', className: string) => <FilePicker className={className} accept=".csv,.tsv,.txt,.xlsx,.xls" onTake={take}>{t(label)}</FilePicker>;

  const plural = (n: number) => (n === 1 ? 'one' as const : 'other' as const);
  const shopOrders = file !== null && kind === 'orders' && isShopify(file.table.headers) ? shopSales(file.table).length : null;
  const out = <Link className="btn quiet" to="/ledger"><Icon name="back" />{t('import.back')}</Link>;

  if (brought !== null) {
    const { saved, moved } = brought;
    return (
      <>
        <nav aria-label={t('nav.money')}>{out}</nav>
        <h1>{t('import.title')}</h1>
        <section className="card">
          <h2 ref={focusHere} tabIndex={-1}>{saved > 0 ? t(`import.done.${kind}.${plural(saved)}`, { n: saved }) : kind === 'ads' && moved > 0 ? t('import.done.ads') : moved > 0 ? t(`import.done.moved.${plural(moved)}`, { n: moved }) : t('import.done.nothing')}</h2>
          {kind !== 'ads' && saved > 0 && moved > 0 && <p>{t(`import.done.also.${plural(moved)}`, { n: moved })}</p>}
          <p>{t('import.done.later')}</p>
          <div className="actions">
            <Link className="btn primary" to={brought.see ?? (kind === 'orders' ? '/ledger/orders' : '/ledger')}>{t(brought.see === undefined ? (kind === 'orders' ? 'import.see.orders' : 'import.see.expenses') : 'went.see')}</Link>
            <button type="button" className="btn quiet" onClick={again}>{t('import.again')}</button>
          </div>
        </section>
      </>
    );
  }
  return (
    <>
      <nav aria-label={t('nav.money')}>
        {understood === null ? out : <button type="button" className="btn quiet" onClick={() => { setUnderstood(null); }}><Icon name="back" />{t('import.columns.back')}</button>}
      </nav>
      <h1 key={understood === null ? 'columns' : 'review'} ref={understood === null ? undefined : focusHere} tabIndex={-1}>{t('import.title')}</h1>
      {file === null && (
        <>
          <section className="card">
            <p>{t('import.how')}</p>
            <Ask question={t('import.what')} options={[['orders', 'import.orders'], ['expenses', 'import.expenses'], ['ads', 'import.ads']]} chosen={kind} onPick={setKind} />
            {kind === 'ads' && <p>{t('import.ads.how')}</p>}
            <p className="muted small">{t('import.limits', { mb: MOST_MB, rows })}</p>
            {error !== null && <p className="neg" role="alert">{t(`import.${error}`, { rows })}</p>}
            <div className="actions">
              {picker('import.choose', 'btn primary')}
              {kind === 'orders' && <button type="button" className="btn quiet" onClick={() => { setIsHow(true); }}>{t('import.shop.how')}</button>}
            </div>
            {busy && <p className="muted" role="status">{t('import.reading')}</p>}
          </section>
          <section className="card"><h2>{t('import.privacy')}</h2><p>{t('import.privacy.text')}</p></section>
        </>
      )}
      {file !== null && understood === null && (
        <section className="card">
          <div className="row"><h2 key={file.n} ref={focusHere} tabIndex={-1}>{file.name}</h2>{picker('import.choose.other', 'btn quiet')}</div>
          <p>{shopOrders === null ? t(`import.has.${kind}.${plural(file.table.rows.length)}`, { n: file.table.rows.length }) : t(`import.has.shop.${plural(shopOrders)}`, { n: shopOrders })}</p>
        </section>
      )}
      {/* Kept while the review is on screen, so coming back finds every answer. */}
      {file !== null && <div hidden={understood !== null}><ColumnsForm key={file.n} kind={kind} table={file.table} onDone={setUnderstood} /></div>}
      {isHow && (
        <Sheet title={t('import.shop.title')} onClose={() => { setIsHow(false); }}>
          <ol className="steps">
            <li><h3>{t('import.shop.export')}</h3><div className="actions"><OutLink to="https://admin.shopify.com">{t('import.shop.open')}</OutLink></div></li>
            <li><h3>{t('import.shop.dates')}</h3><p>{t('import.shop.either')}</p></li>
            <li><h3>{t('import.shop.here')}</h3><p>{t('import.shop.mail')}</p></li>
          </ol>
          {error !== null && <p className="neg" role="alert">{t(`import.${error}`, { rows })}</p>}
          <div className="actions">{picker('import.choose', 'btn primary')}</div>
          <p className="muted small">{t('import.shop.stays')}</p>
        </Sheet>
      )}
      {understood !== null && <Review understood={understood} onDone={setBrought} onLeave={() => { void navigate('/ledger'); }} />}
    </>
  );
}
