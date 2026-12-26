import { dayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import { useTask } from '../ui/useTask.ts';
import { type ApartRow, useApart, useWriteMeta } from './useMeta.ts';

const ANSWERS = ['meta', 'both', 'kept'] as const;

function Question({ name, product, days, onAnswered }: { name: string; product: string | null; days: readonly ApartRow[]; onAnswered: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { tell } = useWriteMeta();
  const { busy, error, run } = useTask<MessageKey>();
  const answer = (said: (typeof ANSWERS)[number]) => run(async () => {
    const failure = await tell(product, days.map(({ day }) => day), said);
    if (failure === null) onAnswered();
    return failure;
  });
  const sum = (key: 'meta_minor' | 'noted_minor') => pesos(days.reduce((total, row) => total + row[key], 0), i18n);
  const values = { n: days.length, day: dayName(days[0]?.day ?? '', locale), noted: sum('noted_minor'), said: sum('meta_minor') };
  return (
    <li>
      <h3>{name}</h3>
      <p>{t(days.length === 1 ? 'meta.apart.one' : 'meta.apart.other', values)}</p>
      {days.length > 1 && (
        <details>
          <summary>{t('meta.apart.days')}</summary>
          <table className="parts">
            <thead><tr><th scope="col">{t('meta.apart.day')}</th><th scope="col">{t('meta.apart.yours')}</th><th scope="col">Meta</th></tr></thead>
            <tbody>{days.map(({ day, noted_minor: noted, meta_minor: theirs }) => <tr key={day}><th scope="row">{dayName(day, locale)}</th><td className="num">{pesos(noted, i18n)}</td><td className="num">{pesos(theirs, i18n)}</td></tr>)}</tbody>
          </table>
        </details>
      )}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {ANSWERS.map((said) => (
          <button key={said} type="button" className="btn" aria-disabled={busy} aria-label={`${t(`meta.apart.${said}`)}: ${name}`} onClick={() => { void answer(said); }}>
            {t(`meta.apart.${said}`)}
          </button>
        ))}
      </div>
    </li>
  );
}

/** Days when Meta says more than the person wrote: theirs stays in the accounts until they say otherwise, and it is asked once for each product. */
export function Apart({ nameOf, onAnswered }: { nameOf: (product: string | null) => string; onAnswered: () => void }) {
  const { t } = useI18n();
  const { data: rows = [] } = useApart();
  if (rows.length === 0) return null;
  const products = [...new Set(rows.map(({ product_id: product }) => product))];
  return (
    <section className="card">
      <h2>{t('meta.apart')}</h2>
      <p>{t('meta.apart.how')}</p>
      <ul className="list">{products.map((product) => <Question key={product} name={product === null ? t('meta.apart.loose') : nameOf(product)} product={product} onAnswered={onAnswered} days={rows.filter((row) => row.product_id === product)} />)}</ul>
    </section>
  );
}
