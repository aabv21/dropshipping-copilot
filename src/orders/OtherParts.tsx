import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import type { OrderRow } from './useOrders.ts';

const COLORS = ['kept', 'ads', 'shipping', 'fees', 'other', 'product'] as const;

/** The whole order of the shop that this one is a part of, and which of the others move with it. */
export function OtherParts({ parts, parcel, nameOf }: { parts: readonly OrderRow[]; parcel: readonly OrderRow[]; nameOf: (product: string) => string }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const whole = parts.reduce((sum, { amount_minor: minor }) => sum + minor, 0);
  return (
    <section className="said">
      <h3>{t('order.part', { amount: pesos(whole, i18n) })}</h3>
      <div className="tape" aria-hidden="true">
        {parts.map(({ id, amount_minor: minor, product_id: product }, index) => <span key={id} data-part={COLORS[index % COLORS.length]} style={{ flex: `${String(minor)} 0 0` }}><b>{nameOf(product)}</b></span>)}
      </div>
      <table className="parts"><tbody>{parts.map(({ id, amount_minor: minor, product_id: product }) => <tr key={id}><th scope="row">{nameOf(product)}</th><td className="num">{pesos(minor, i18n)}</td></tr>)}</tbody></table>
      <p className="muted small">{t('order.part.shared')}</p>
      {parcel.length > 0 && <p>{t('order.part.along', { products: new Intl.ListFormat(REGION[locale]).format(parcel.map(({ product_id: product }) => nameOf(product))) })}</p>}
    </section>
  );
}
