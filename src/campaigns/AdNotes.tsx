import { otherPrice } from '../../supabase/functions/_shared/campaign/guide.ts';
import { review } from '../../supabase/functions/_shared/campaign/review.ts';
import { useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import { Icon } from '../ui/Icon.tsx';
import type { ShownAd } from './useCampaign.ts';

/** What to look at again in an ad, in a line: the words that may not be allowed, and a price that the product no longer has. */
export function AdNotes({ ad: { title, text }, price }: { ad: Pick<ShownAd, 'title' | 'text'>; price: number | null }) {
  const i18n = useI18n();
  const { t } = i18n;
  const all = `${title}\n${text}`;
  const flags = review(all).length;
  const old = otherPrice(all, price);
  return (
    <>
      {flags > 0 && <p className="tag"><Icon name="edit" />{t(flags === 1 ? 'camp.flags.one' : 'camp.flags.other', { n: flags })}</p>}
      {old !== null && price !== null && <p className="tag"><Icon name="edit" />{t('camp.price.other', { said: pesos(old, i18n), now: pesos(price, i18n) })}</p>}
    </>
  );
}
