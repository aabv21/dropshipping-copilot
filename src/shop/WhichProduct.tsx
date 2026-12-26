import { useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, useProductId, useProducts } from '../products/useProducts.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { type ProductAsk, useAnswer } from './useSales.ts';

/** Which product of the accounts is one of the shop. It is asked once, and none is suggested: a sale on the wrong product spoils its test. */
export function WhichProduct({ ask, onAnswered, onClose }: { ask: ProductAsk; /** With how many sales it let in. */ onAnswered: (entered: number) => void; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const productId = useProductId();
  const { data: products } = useProducts();
  const { tellProduct } = useAnswer();
  const [picked, setPicked] = useState<PickedProduct>({ id: '', name: products?.length === 0 ? ask.title : null });
  const n = ask.sales.length;
  const problem = () => {
    if (picked.name === null) return picked.id === '' ? { field: 'product', text: t('sale.product.missing') } : null;
    return picked.name.trim() === '' ? { field: 'name', text: t('product.name.missing') } : null;
  };
  const save = async () => {
    const found = await productId(picked);
    if ('error' in found) return found.error;
    const answer = await tellProduct(ask.product, found.id);
    if (answer.failure === null) onAnswered(answer.data ?? 0);
    return answer.failure;
  };
  return (
    <Sheet title={t('waits.product.title')} onClose={onClose}>
      <p className="long">{t('waits.product.there', { title: ask.title })}</p>
      <CheckForm problem={problem} save={save} onDone={onClose} buttons={(busy) => (
        <>
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          <button type="button" className="btn quiet" onClick={onClose}>{t('waits.later')}</button>
        </>
      )}>
        {(errorOf) => (
          <>
            <ProductPicker label={t('waits.product.here')} none={t('waits.product.none')} picked={picked} error={errorOf(picked.name === null ? 'product' : 'name')}
              onChange={(next) => { setPicked(picked.name === null && next.name === '' ? { id: '', name: ask.title } : next); }} />
            <p>{t(n === 1 ? 'waits.product.lets.one' : 'waits.product.lets.other', { n, amount: pesos(ask.minor, i18n) })}</p>
            {ask.others > 0 && <p>{t(n === 1 ? 'waits.product.also' : ask.others === 1 ? 'waits.product.also.one' : 'waits.product.also.other', { n: ask.others })}</p>}
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
