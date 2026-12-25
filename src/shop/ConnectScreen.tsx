import { type ReactNode, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';

import { usePremium } from '../account/usePremium.ts';
import { useI18n } from '../i18n/index.ts';
import { SHOP_STEP_KEY } from '../lib/offlineCache.ts';
import { Copy } from '../ui/Copy.tsx';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { OutLink } from '../ui/OutLink.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { StepHead } from '../ui/StepHead.tsx';
import { KeyForm } from './KeyForm.tsx';
import { Connected, HOW, NOTICES, stepTo, Told } from './parts.tsx';
import { addressOf, isConnected, type ShopRow, useShop } from './useShop.ts';

const STEPS = 3;
const SHOP = '/more/shop';

const Later = () => { const { t } = useI18n(); return <Link className="btn quiet" to={SHOP}>{t('shop.later')}</Link>; };

function Head({ step, turn = 0, title }: { step: number; turn?: number; title: string }) {
  const { t } = useI18n();
  return <StepHead place={t('nav.more')} back={t(step === 0 ? 'more.back' : 'shop.title')} to={step === 0 ? '/more' : SHOP} title={title} step={step} turn={turn} of={STEPS} />;
}

/** What to write in each box of Shopify. */
function Values({ rows }: { rows: readonly (readonly [name: string, value: string, extra?: ReactNode])[] }) {
  return <dl className="copies">{rows.map(([name, value, extra]) => <div key={name}><dt>{name}</dt><dd><span>{value}</span>{extra}</dd></div>)}</dl>;
}

function Where({ shop }: { shop: ShopRow }) {
  const { t } = useI18n();
  const address = addressOf(shop);
  return (
    <>
      <section className="card bleed c7">
        <ol className="steps">
          <li><h2>{t('shop.where.open')}</h2><p>{t('shop.where.path')}</p><div className="actions"><OutLink to="https://admin.shopify.com">{t('import.shop.open')}</OutLink></div></li>
          <li>
            <h2>{t('shop.where.fill')}</h2>
            <Values rows={[
              [t('shop.where.event'), t('shop.event.created')], [t('shop.where.format'), 'JSON'],
              [t('shop.where.url'), address, <Copy key="copy" text={address} label={t('shop.where.copy')} />], [t('shop.where.version'), t('shop.where.version.same')],
            ]} />
          </li>
          <li><h2>{t('shop.where.other')}</h2><Values rows={[[t('shop.where.event'), t('shop.event.updated')]]} /><p className="muted small">{t('shop.where.why')}</p></li>
        </ol>
        <div className="actions"><Link className="btn primary" to={stepTo(2)} onClick={() => { localStorage.setItem(SHOP_STEP_KEY, shop.address); }}>{t('shop.where.done')}</Link><Later /></div>
      </section>
      <section className="card c5"><h2>{t('shop.where.yours')}</h2><p>{t('shop.where.secret')}</p><p className="muted small">{t('shop.where.names')}</p></section>
    </>
  );
}

function Key({ children, form }: { children: ReactNode; form: ReactNode }) {
  const { t } = useI18n();
  return (
    <>
      <section className="card bleed c7">{children}{form}</section>
      <section className="card c5"><h2>{t('shop.key.for')}</h2><p>{t('shop.key.signs')}</p><p>{t('shop.key.cannot')}</p></section>
    </>
  );
}

/** It changes by itself as each notice comes. */
function Test({ shop, onSaved }: { shop: ShopRow; onSaved: () => void }) {
  const { t } = useI18n();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const came = NOTICES.filter(({ at }) => shop[at] !== null);
  const [first] = came;
  const isRefused = shop.refused_at !== null;
  return (
    <>
      {/* Only what changes, and once: the rest is on screen. */}
      <p className="hidden" role="status">{isRefused ? t('shop.refused.said') : first === undefined ? '' : t('shop.test.said', { name: t(first.name) })}</p>
      {isRefused ? (
        <Key form={<KeyForm onSaved={onSaved} />}><p className="lead">{t('shop.refused.what')}</p><p>{t('shop.refused.why')}</p></Key>
      ) : (
        <>
          <section className="card bleed c7">
            <p>{t('shop.test.how')}</p>
            <Told shop={shop} />
            <p className="muted small">{t(first === undefined ? 'shop.test.both' : 'shop.test.one')}</p>
            <div className="actions"><Link className="btn" to="?open=help" preventScrollReset>{t('shop.test.help')}</Link><Later /></div>
          </section>
          <section className="card c5"><h2>{t('shop.test.real')}</h2><p>{t('shop.test.real.what')}</p></section>
        </>
      )}
      {!isRefused && params.get('open') === 'help' && (
        <Sheet title={t('shop.help')} onClose={() => { void navigate(stepTo(3), { replace: true, preventScrollReset: true }); }}>
          <ul className="list">
            <li><h3>{t('shop.where.url')}</h3><p>{t('shop.help.url')}</p><div className="actions"><Copy text={addressOf(shop)}>{t('shop.help.copy')}</Copy></div></li>
            <li><h3>{t('shop.help.format')}</h3><p>{t('shop.help.format.what')}</p></li>
            <li><h3>{t('shop.help.event')}</h3><p>{t('shop.help.event.what')}</p></li>
          </ul>
        </Sheet>
      )}
    </>
  );
}

function Done({ shop, isNews }: { shop: ShopRow; isNews: boolean }) {
  const { t } = useI18n();
  return (
    <>
      <Connected shop={shop} focus={isNews ? focusHere : undefined} />
      <section className="card c7">
        <h2>{t('shop.before')}</h2>
        <p>{t('shop.before.what')}</p>
        <div className="actions"><Link className="btn primary" to={HOW}>{t('shop.before.bring')}</Link><Link className="btn quiet" to={SHOP}>{t('shop.before.skip')}</Link></div>
      </section>
    </>
  );
}

/** Three steps, most of them in another tab. What the shop has done decides how far this can go. */
function Connecting({ shop, asked }: { shop: ShopRow; asked: number }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  // How many times the key was corrected while waiting for the test.
  const [fixed, setFixed] = useState(0);
  const [hasWaited, setHasWaited] = useState(false);
  if (!hasWaited && !isConnected(shop)) setHasWaited(true);
  if (asked === 1) return <><Head step={1} title={t('shop.where')} /><Where shop={shop} /></>;
  if (asked !== 3) {
    const form = <KeyForm onSaved={() => { void navigate(stepTo(3)); }}><Link className="btn quiet" to={stepTo(1)}>{t('shop.key.back')}</Link></KeyForm>;
    return <><Head step={2} title={t('shop.key.title')} /><Key form={form}><p>{t('shop.key.where')}</p></Key></>;
  }
  if (isConnected(shop)) return <><Head step={0} title={t('shop.title')} /><Done shop={shop} isNews={hasWaited} /></>;
  return (
    <>
      <Head step={3} turn={fixed} title={t(shop.refused_at === null ? 'shop.test' : 'shop.refused')} />
      <Test shop={shop} onSaved={() => { setFixed((now) => now + 1); }} />
    </>
  );
}

export function ConnectScreen() {
  const { step } = useParams();
  const premium = usePremium();
  const query = useShop(step === '3');
  const { data: shop } = query;
  if (premium.data === false || shop === null) return <Navigate to={SHOP} replace />;
  if (premium.data === undefined || shop === undefined) return <DataNotice query={premium.data === undefined ? premium : query} />;
  // There is nothing to test before the key.
  if (step === '3' && !shop.has_key) return <Navigate to={stepTo(2)} replace />;
  return <Connecting shop={shop} asked={Number(step)} />;
}
