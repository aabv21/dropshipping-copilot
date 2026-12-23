import { useI18n } from '../i18n/index.ts';

/** A place that isn't built yet: says what it will do, with no made-up data. */
export function SoonScreen({ place }: { place: 'radar' | 'camera' | 'money' }) {
  const { t } = useI18n();
  return (
    <>
      <h1>{t(`nav.${place}`)}</h1>
      <section className="card">
        <h2>{t('soon.title')}</h2>
        <p>{t(`soon.${place}`)}</p>
      </section>
    </>
  );
}
