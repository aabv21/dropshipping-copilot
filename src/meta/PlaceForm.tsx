import { useState } from 'react';

import { useCampaigns } from '../campaigns/useCampaign.ts';
import { usedAds, WhichAd } from '../campaigns/WhichAd.tsx';
import { useI18n } from '../i18n/index.ts';
import { Ask, CheckForm, type Problem } from '../market/CheckForm.tsx';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, useProductId } from '../products/useProducts.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { type MetaAdRow, useWriteMeta } from './useMeta.ts';

const PLACES = [['product', 'meta.place.product'], ['none', 'meta.place.none'], ['out', 'meta.place.out']] as const;

/** What an ad of Meta is here. No product is suggested: on the wrong one it spoils a test, and nobody would notice. */
export function PlaceForm({ ad, onDone, onClose }: { ad: MetaAdRow; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const productId = useProductId();
  const { place: write } = useWriteMeta();
  const { data: campaigns = [] } = useCampaigns();
  const [place, setPlace] = useState(ad.place ?? undefined);
  const [picked, setPicked] = useState<PickedProduct>({ id: ad.product_id ?? '', name: null });
  const [number, setNumber] = useState(ad.ad_number as 1 | 2 | 3 | null);
  // The newest one: it is the one whose ads may be running.
  const campaign = place === 'product' && picked.name === null ? campaigns.find((one) => one.product_id === picked.id && usedAds(one).length > 0) : undefined;

  const problem = (): Problem => {
    if (place === undefined) return { text: t('meta.place.missing') };
    if (place !== 'product') return null;
    if (picked.name === null) return picked.id === '' ? { field: 'product', text: t('meta.place.product.missing') } : null;
    return picked.name.trim() === '' ? { field: 'name', text: t('product.name.missing') } : null;
  };
  const save = async () => {
    if (place !== 'product') return write([ad.meta_ad], place ?? 'out');
    const found = await productId(picked);
    return 'error' in found ? found.error : write([ad.meta_ad], place, found.id, campaign === undefined ? undefined : number ?? undefined);
  };
  return (
    <Sheet title={t('meta.place')} onClose={onClose}>
      <p className="long"><strong>{ad.name}</strong></p>
      <CheckForm problem={problem} save={save} onDone={onDone} buttons={(busy) => (
        <>
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          <button type="button" className="btn quiet" onClick={onClose}>{t('waits.later')}</button>
        </>
      )}>
        {(errorOf) => (
          <>
            <Ask question={t('meta.place.whose')} options={PLACES} chosen={place} onPick={setPlace} />
            {place === 'product' && (
              <ProductPicker label={t('meta.place.which')} none={t('waits.product.none')} picked={picked} error={errorOf(picked.name === null ? 'product' : 'name')}
                onChange={(next) => { setPicked(next); setNumber(null); }} />
            )}
            {campaign !== undefined && <WhichAd question={t('meta.place.ad')} campaign={campaign} chosen={number} onPick={setNumber}><p className="muted small">{t('meta.place.ad.why')}</p></WhichAd>}
            {place === 'out' && <p>{t('meta.place.out.what')}</p>}
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
