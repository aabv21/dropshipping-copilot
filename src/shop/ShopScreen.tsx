import type { ReactNode } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { usePremium } from '../account/usePremium.ts';
import { dayName, dayOf, monthSaid } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { SHOP_STEP_KEY } from '../lib/offlineCache.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { CloseSheet } from './CloseSheet.tsx';
import { FileLinks, stepTo, Told } from './parts.tsx';
import { ShopState } from './ShopState.tsx';
import { useReceived, useShopNeeds, useWaiting } from './useSales.ts';
import { isConnected, type ShopRow, useShop, useWriteShop } from './useShop.ts';

const CLOSE = '?open=close';
const OTHERS = '?open=others';
const KEPT = ['shop.in.order', 'shop.in.products', 'shop.in.total', 'shop.in.state'] as const;
const NOT_KEPT = ['shop.out.name', 'shop.out.phone', 'shop.out.address', 'shop.out.notes'] as const;

/** Where it was left. Whether the notices were made is only known in Shopify, so the way to the second step is remembered on this device. */
const stepOf = ({ has_key: hasKey, address }: ShopRow) => (hasKey ? 3 : localStorage.getItem(SHOP_STEP_KEY) === address ? 2 : 1);

/** What is taken of each order, and what isn't. */
function Takes() {
  const { t } = useI18n();
  return (
    <section className="card c5">
      <h2>{t('shop.takes')}</h2>
      <div className="sorts">
        <div><h3>{t('shop.in')}</h3><ul>{KEPT.map((key) => <li key={key}><Icon name="check" /><span>{t(key)}</span></li>)}</ul></div>
        <div><h3>{t('shop.out')}</h3><ul>{NOT_KEPT.map((key) => <li key={key}><Icon name="cross" /><span>{t(key)}</span></li>)}</ul></div>
      </div>
      <p className="muted small">{t('shop.takes.how')}</p>
    </section>
  );
}

const Alone = ({ look, children }: { look: string; children: ReactNode }) => {
  const { t } = useI18n();
  return (
    <section className={`card ${look}`}>
      <div className="top"><h2>{t('shop.alone')}</h2><span className="chip"><Icon name="star" />{t('plan.premium')}</span></div>
      {children}
    </section>
  );
};

/** Premium, with no shop yet: both ways. */
function Ways() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { open } = useWriteShop();
  const { busy, error, run } = useTask<MessageKey>();
  const connect = () => run(async () => {
    const failure = await open();
    if (failure === null) void navigate(stepTo(1));
    return failure;
  });
  return (
    <>
      <Alone look="bleed c7">
        <p className="lead">{t('shop.alone.what')}</p>
        <p>{t('shop.alone.how')}</p>
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions"><button type="button" className="btn primary" aria-disabled={busy} onClick={() => { void connect(); }}>{t('shop.connect')}</button></div>
      </Alone>
      <Takes />
      <section className="card"><h2>{t('shop.file')}</h2><p>{t('shop.file.what')}</p><FileLinks /></section>
    </>
  );
}

/** Without Premium the file does the same, and only who brings it changes. */
function Free({ shop }: { shop: ShopRow | null }) {
  const { t } = useI18n();
  return (
    <>
      <section className="card bleed c7"><h2>{t('shop.free')}</h2><p className="lead">{t('shop.free.what')}</p><p>{t('shop.free.how')}</p><FileLinks primary /></section>
      <Takes />
      <Alone look="">
        <p>{t(shop === null ? 'shop.free.alone' : 'shop.free.ended')}</p>
        <div className="actions"><Link className="btn" to="/more/plan">{t('shop.free.plan')}</Link>{shop !== null && <Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link>}</div>
      </Alone>
    </>
  );
}

function Unfinished({ shop }: { shop: ShopRow }) {
  const { t } = useI18n();
  const step = stepOf(shop);
  return (
    <>
      <section className="card bleed c7">
        <h2>{t('shop.unfinished')}</h2>
        <p>{t('shop.unfinished.at', { n: step })}</p>
        {shop.refused_at !== null && <p className="neg">{t('shop.refused.what')}</p>}
        {step === 3 && <Told shop={shop} />}
        <div className="actions"><Link className="btn primary" to={stepTo(step)}>{t('step.next')}</Link><Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link></div>
      </section>
      <Takes />
      <section className="card"><h2>{t('shop.file')}</h2><p>{t('shop.file.what')}</p><FileLinks /></section>
    </>
  );
}

/** How many sales came, and what became of them. */
function Sales() {
  const { locale, t } = useI18n();
  const month = dayOf(new Date()).slice(0, 7);
  const { data: received } = useReceived(`${month}-01`);
  const { waiting } = useShopNeeds();
  const others = (useWaiting().data ?? []).filter(({ waits }) => waits === 'currency').length;
  return (
    <section className="card c5">
      <h2>{t('shop.sales')}</h2>
      <table className="parts">
        <tbody>
          {received !== undefined && <tr><th scope="row">{t('shop.sales.came', { month: monthSaid(month, locale) })}</th><td className="num">{received}</td></tr>}
          <tr><th scope="row">{t('shop.sales.wait')}</th><td className="num">{waiting.length}</td></tr>
          {others > 0 && <tr><th scope="row">{t('shop.sales.others')}</th><td className="num">{others}</td></tr>}
        </tbody>
      </table>
      {others > 0 && <div className="actions"><Link className="btn quiet" to={OTHERS} preventScrollReset>{t('shop.others.see')}</Link></div>}
    </section>
  );
}

/** The ones in another currency aren't added up, so which they are has to be said. */
function OthersSheet({ onClose }: { onClose: () => void }) {
  const { locale, t } = useI18n();
  const others = (useWaiting().data ?? []).filter(({ waits }) => waits === 'currency');
  return (
    <Sheet title={t('shop.others')} onClose={onClose}>
      <p>{t('shop.others.why')}</p>
      <ul className="list">
        {others.map(({ shop_order: id, name, currency, day }) => <li key={id}><strong>Shopify #{name}</strong><p className="muted small">{t('shop.others.one', { currency, day: dayName(day, locale) })}</p></li>)}
      </ul>
      <div className="actions"><Link className="btn" to={address('/ledger/orders', { open: 'new' })}>{t('shop.others.write')}</Link></div>
    </Sheet>
  );
}

function Working({ shop }: { shop: ShopRow }) {
  const { locale, t } = useI18n();
  return (
    <>
      <ShopState shop={shop} />
      <Sales />
      <section className="card c7">
        <h2>{t('shop.yours')}</h2>
        <table className="parts">
          <tbody>
            {shop.domain !== null && <tr><th scope="row">{t('shop.domain')}</th><td className="long">{shop.domain}</td></tr>}
            <tr><th scope="row">{t('shop.since')}</th><td>{dayName(dayOf(shop.since), locale)}</td></tr>
          </tbody>
        </table>
        <div className="actions"><Link className="btn" to={stepTo(2)}>{t('shop.key.change')}</Link><Link className="btn quiet" to={CLOSE} preventScrollReset>{t('shop.close')}</Link></div>
      </section>
    </>
  );
}

/** The sales of a shop: by themselves or with a file. */
export function ShopScreen() {
  const { t } = useI18n();
  const premium = usePremium();
  const query = useShop();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const { data: shop } = query;
  const leave = () => { void navigate('/more/shop', { replace: true, preventScrollReset: true }); };
  const isKnown = premium.data !== undefined && shop !== undefined;
  return (
    <>
      <nav aria-label={t('nav.more')}><Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link></nav>
      <h1>{t('shop.title')}</h1>
      <DataNotice query={premium.data === undefined ? premium : query} />
      {isKnown && (!premium.data ? <Free shop={shop} /> : shop === null ? <Ways /> : isConnected(shop) ? <Working shop={shop} /> : <Unfinished shop={shop} />)}
      {shop !== undefined && shop !== null && params.get('open') === 'close' && <CloseSheet onClose={leave} />}
      {params.get('open') === 'others' && <OthersSheet onClose={leave} />}
    </>
  );
}
