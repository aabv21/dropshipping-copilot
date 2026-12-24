import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import { type Part, Ruler } from '../ui/Ruler.tsx';

/** What the app is for, shown before signing in. The figures are invented and labelled as an example. */
export function ExampleSale() {
  const { locale, t } = useI18n();
  const parts: Part[] = [
    { kind: 'product', label: t('part.product'), minor: 28_000 },
    { kind: 'shipping', label: t('part.shipping'), minor: 19_350 },
    { kind: 'fees', label: t('part.fees'), minor: 3_600 },
    { kind: 'ads', label: t('part.ads'), minor: 25_463 },
    { kind: 'kept', label: t('part.kept'), minor: 13_487 },
  ];
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  return (
    <section className="card">
      <h2>{t('door.example', { price: pesos(parts.reduce((sum, part) => sum + part.minor, 0)) })}</h2>
      <p>{t('door.example.left')} <strong>{pesos(13_487)}</strong>. {t('door.example.why')}</p>
      <Ruler parts={parts} />
    </section>
  );
}
