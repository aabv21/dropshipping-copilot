import { Link } from 'react-router';

import type { Learned } from '../../supabase/functions/_shared/lessons.ts';
import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { useI18n } from '../i18n/index.ts';
import { hasScore } from '../market/Answer.tsx';
import { pesos, signed } from '../market/words.ts';

/** What the app learned from the person that is about this product: never used in silence. `without` is what it would have said. */
export function LearnedCard({ learned: { used, reminders }, verdict, without, price }: { learned: Learned; verdict: Verdict; without: Verdict; price: number | null }) {
  const i18n = useI18n();
  const { t } = i18n;
  // While the score doesn't count, neither does what was added to it.
  const counted = hasScore(verdict) || hasScore(without) ? used : [];
  const reminded = [...used.filter((lesson) => !counted.includes(lesson)), ...reminders];
  if (counted.length + reminded.length === 0) return null;
  return (
    <section className="card">
      <h2>{t(counted.length > 0 ? 'lesson.used' : 'lesson.remember')}</h2>
      <ul className="list learned">
        {counted.map(({ id, text, other_way, points }) => (
          <li key={id}>
            <div className="row"><p className="lead">{text}</p><p className="num"><strong>{t('lesson.points', { n: signed(points, i18n) })}</strong></p></div>
            {other_way !== '' && <p>{other_way}</p>}
          </li>
        ))}
        {reminded.map(({ id, text, other_way }) => <li key={id}><p className="lead">{text}</p>{other_way !== '' && <p>{other_way}</p>}</li>)}
      </ul>
      {counted.length > 0 && (
        <p>
          {without.key === verdict.key ? t('lesson.without.same', { n: without.score.total }) : t('lesson.without', { n: without.score.total, verdict: t(`verdict.${without.key}`) })}
          {price !== null && counted.some(({ price_from: from }) => from !== null) && ` ${t('lesson.sold', { price: pesos(price, i18n) })}`}
        </p>
      )}
      <div className="actions"><Link className="btn" to="/more/learned">{t('lesson.see')}</Link></div>
    </section>
  );
}
