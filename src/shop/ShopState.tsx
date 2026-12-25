import { Link } from 'react-router';

import { daysBetween } from '../../supabase/functions/_shared/days.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { numbersOf } from './numbers.ts';
import { FILE, HOW, stepTo } from './parts.tsx';
import { Tickets } from './Tickets.tsx';
import { type NumberRow, useAnswer, useShopNumbers } from './useSales.ts';
import type { ShopRow } from './useShop.ts';

/** Shopify can stop sending without a word, so after this long with nothing it isn't said that all is well. */
const QUIET_DAYS = 7;
const LOOK = 'card bleed c7';

function LastTold({ at }: { at: string }) {
  const { locale, t } = useI18n();
  const day = dayOf(at);
  const time = new Intl.DateTimeFormat(REGION[locale], { hour: 'numeric', minute: '2-digit' }).format(new Date(at));
  return <p>{day === dayOf(new Date()) ? t('shop.last.today', { time }) : t('shop.last.day', { day: dayName(day, locale) })}</p>;
}

function Missing({ row, missing }: { row: readonly NumberRow[]; missing: readonly NumberRow[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { notSales } = useAnswer();
  const { busy, error, run } = useTask<MessageKey>();
  const isOne = missing.length === 1;
  return (
    <>
      <section className={LOOK}>
        <h2>{t(isOne ? 'shop.missing.one' : 'shop.missing.other', { n: missing.length })}</h2>
        <Tickets row={row} />
        <p className="lead">{t(isOne ? 'shop.missing.which.one' : 'shop.missing.which.other', { numbers: numbersOf(missing.map(({ name }) => name), i18n) })}</p>
        <p>{t('shop.missing.how')}</p>
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions">
          <Link className="btn primary" to={FILE}>{t('shop.missing.bring')}</Link>
          <Link className="btn quiet" to={HOW}>{t('shop.file.how')}</Link>
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { void run(() => notSales(missing.map(({ number }) => number))); }}>{t(isOne ? 'shop.missing.not.one' : 'shop.missing.not.other')}</button>
        </div>
      </section>
      <section className="card c5"><h2>{t('shop.again')}</h2><p>{t('shop.again.what')}</p><div className="actions"><Link className="btn" to={stepTo(1)}>{t('shop.again.how')}</Link></div></section>
    </>
  );
}

/** How the connection is going, with what shows it. That it is well is said only when there is a reason to. */
export function ShopState({ shop }: { shop: ShopRow }) {
  const { t } = useI18n();
  const query = useShopNumbers();
  const { data: row } = query;
  const { last_at: last, refused_at: refused } = shop;
  if (refused !== null && (last === null || Date.parse(refused) > Date.parse(last))) {
    return (
      <section className={LOOK}>
        <h2>{t('shop.refused')}</h2>
        <p>{t('shop.refused.now')}</p>
        <div className="actions"><Link className="btn primary" to={stepTo(2)}>{t('shop.key.change')}</Link></div>
      </section>
    );
  }
  if (row === undefined) return <DataNotice query={query} />;
  const missing = row.filter(({ state }) => state === 'missing');
  if (missing.length > 0) return <Missing row={row} missing={missing} />;
  const quiet = daysBetween(dayOf(last ?? shop.since), dayOf(new Date()));
  if (quiet >= QUIET_DAYS) {
    return (
      <section className={LOOK}>
        <h2>{t('shop.quiet', { n: quiet })}</h2>
        <p>{t('shop.quiet.what')}</p>
        <div className="actions"><Link className="btn primary" to={stepTo(1)}>{t('shop.again.how')}</Link><Link className="btn quiet" to={FILE}>{t('shop.missing.bring')}</Link></div>
      </section>
    );
  }
  const isProved = row.filter(({ state }) => state === 'here').length > 1;
  return (
    <section className={LOOK}>
      <div className="top"><h2>{t(isProved ? 'shop.whole' : 'shop.begins')}</h2><span className="chip pos"><Icon name="check" />{t('shop.connected')}</span></div>
      <Tickets row={row} />
      {!isProved && <p>{t('shop.begins.what')}</p>}
      {last !== null && <LastTold at={last} />}
      <div className="actions"><Link className="btn primary" to="/ledger/orders">{t('shop.orders')}</Link></div>
    </section>
  );
}
