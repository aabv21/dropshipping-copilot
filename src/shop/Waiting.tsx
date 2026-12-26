import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { usePremium } from '../account/usePremium.ts';
import { useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { pesos } from '../market/words.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { numbersOf } from './numbers.ts';
import { SameSale } from './SameSale.tsx';
import { productAsks, type SaleRow, useShopNeeds, useShopProducts } from './useSales.ts';
import { stopOf, useShop } from './useShop.ts';
import { WhichProduct } from './WhichProduct.tsx';

function Question({ ask, sales, minor, children }: { ask: string; sales: readonly SaleRow[]; minor: number; children: ReactNode }) {
  const i18n = useI18n();
  return (
    <li>
      <div className="top">
        <div>
          <strong className="long">{ask}</strong>
          <p className="muted small">{i18n.t(sales.length === 1 ? 'waits.about.one' : 'waits.about.other', { n: sales.length, amount: pesos(minor, i18n), numbers: numbersOf(sales.map(({ name }) => name), i18n) })}</p>
        </div>
        {children}
      </div>
    </li>
  );
}

const ORDERS = '/ledger/orders';

/** What the shop told and only the person can finish: which product it is, if they had written it, what never came, and a key that lets nothing in. */
export function Waiting({ nameOf }: { nameOf: (product: string) => string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { waiting, missing } = useShopNeeds();
  const n = waiting.length;
  const names = useShopProducts(n > 0);
  const { data: shopProducts = [] } = names;
  const { data: shop = null } = useShop();
  const { data: premium } = usePremium();
  const [said, setSaid] = useState<string | null>(null);

  const asks = productAsks(waiting, shopProducts);
  const doubled = waiting.filter(({ waits }) => waits === 'same');
  const which = asks.find(({ product }) => product === params.get('is'));
  const same = doubled.find(({ shop_order: id }) => id === params.get('same'));
  const close = () => { void navigate(address(ORDERS), { replace: true, preventScrollReset: true }); };
  return (
    <>
      {names.isError && <DataNotice query={names} />}
      {said !== null && <p key={said} className="notice" role="status" ref={focusHere} tabIndex={-1}>{said}</p>}
      {premium === true && shop !== null && stopOf(shop) === 'refused' && (
        <section className="card">
          <h2>{t('notices.shop.stopped')}</h2>
          <p>{t('notices.shop.refused')}</p>
          <div className="actions"><Link className="btn" to="/more/shop">{t('waits.missing.see')}</Link></div>
        </section>
      )}
      {n > 0 && names.data !== undefined && (
        <section className="card bleed">
          <h2>{t(n === 1 ? 'waits.one' : 'waits.other', { n })}</h2>
          <p className="muted small">{t('waits.out')}</p>
          <ul className="list">
            {asks.map(({ product, title, sales, minor }) => {
              const ask = t('waits.product', { title });
              return <Question key={product} ask={ask} sales={sales} minor={minor}><Link className="btn primary" to={address(ORDERS, { is: product })} preventScrollReset aria-label={`${t('waits.answer')}: ${ask}`}>{t('waits.answer')}</Link></Question>;
            })}
            {doubled.map((sale) => (
              <Question key={sale.shop_order} ask={t('waits.same')} sales={[sale]} minor={sale.lines.reduce((sum, { amount }) => sum + amount, 0)}>
                <Link className="btn" to={address(ORDERS, { same: sale.shop_order })} preventScrollReset aria-label={`${t('waits.compare')}: Shopify #${sale.name}`}>{t('waits.compare')}</Link>
              </Question>
            ))}
          </ul>
        </section>
      )}
      {missing.length > 0 && (
        <section className="card">
          <h2>{t(missing.length === 1 ? 'waits.missing.one' : 'waits.missing.other', { n: missing.length })}</h2>
          <p>{t(missing.length === 1 ? 'shop.missing.which.one' : 'shop.missing.which.other', { numbers: numbersOf(missing.map(({ name }) => name), i18n) })}</p>
          <div className="actions"><Link className="btn" to="/more/shop">{t('waits.missing.see')}</Link></div>
        </section>
      )}
      {which !== undefined && <WhichProduct ask={which} onClose={close} onAnswered={(entered) => { setSaid(t(entered === 0 ? 'waits.entered.none' : entered === 1 ? 'waits.entered.one' : 'waits.entered.other', { n: entered })); }} />}
      {same !== undefined && <SameSale sale={same} products={shopProducts} nameOf={nameOf} onClose={close} onAnswered={(isSame) => { setSaid(t(isSame ? 'waits.same.said.yes' : 'waits.same.said.no')); }} />}
    </>
  );
}
