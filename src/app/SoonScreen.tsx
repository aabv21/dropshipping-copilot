import { useI18n } from '../i18n/index.ts';

/** A place that isn't built yet: says what it will do, with no made-up data. */
export function SoonScreen() {
  const { t } = useI18n();
  return (
    <>
      <h1>{t('nav.camera')}</h1>
      <section className="card">
        <h2>{t('soon.title')}</h2>
        <p>{t('soon.camera')}</p>
      </section>
    </>
  );
}
