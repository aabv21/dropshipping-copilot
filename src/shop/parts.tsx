import { Link } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import type { ShopRow } from './useShop.ts';

/** What the person has to make in their shop, by the name it has there. */
export const NOTICES = [{ name: 'shop.event.created', at: 'created_told_at' }, { name: 'shop.event.updated', at: 'updated_told_at' }] as const;

export const FILE = '/ledger/import';
export const HOW = '/ledger/import?how=shop';
export const stepTo = (step: number) => `/more/shop/connect/${String(step)}`;

/** Which of the two notices already came. */
export function Told({ shop }: { shop: ShopRow }) {
  const { t } = useI18n();
  return (
    <ul className="list">
      {NOTICES.map(({ name, at }) => (
        <li key={at}>
          <div className="top">
            <strong>{t(name)}</strong>
            {shop[at] === null ? <span className="chip"><Icon name="clock" />{t('shop.waiting')}</span> : <span className="chip pos"><Icon name="check" />{t('shop.came')}</span>}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function Connected({ shop, focus }: { shop: ShopRow; /** For who was waiting for it. */ focus?: ((element: HTMLElement | null) => void) | undefined }) {
  const { t } = useI18n();
  return (
    <section className="card bleed c5">
      <p className="figure answer pos" ref={focus} tabIndex={-1}><Icon name="check" />{t('shop.connected')}</p>
      <p>{t('shop.connected.what')}</p>
      <Told shop={shop} />
      {shop.domain !== null && <table className="parts"><tbody><tr><th scope="row">{t('shop.domain')}</th><td className="long">{shop.domain}</td></tr></tbody></table>}
    </section>
  );
}

/** The sales with a file: free, and the only way for those from before. */
export function FileLinks({ primary = false }: { primary?: boolean }) {
  const { t } = useI18n();
  return <div className="actions"><Link className={`btn ${primary ? 'primary' : ''}`} to={FILE}>{t('import.title')}</Link><Link className="btn quiet" to={HOW}>{t('shop.file.how')}</Link></div>;
}
