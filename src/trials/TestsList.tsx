import { Link } from 'react-router';

import { underWay } from '../../supabase/functions/_shared/outcome.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';
import { Icon } from '../ui/Icon.tsx';
import { TestLine } from './TestLine.tsx';
import { pageOf, type Tested } from './useTested.ts';

/** With fewer results, one more or one less would change how often the app seems to be right. */
const ENOUGH = 10;

/** The same words as on the page of each test. */
const RESULT = {
  won: { icon: 'check', tone: 'pos', label: 'result.won' }, lost: { icon: 'cross', tone: 'neg', label: 'result.lost' }, inconclusive: { icon: 'ask', tone: '', label: 'result.inconclusive' },
} as const satisfies Record<string, { icon: string; tone: string; label: MessageKey }>;

function Over({ tested }: { tested: readonly Tested[] }) {
  const i18n = useI18n();
  const { t } = i18n;
  // Only what the app advised says whether it is right, and only once it is known how it went.
  const judged = tested.filter(({ test, outcome }) => test.verdict === 'test' && (outcome === 'won' || outcome === 'lost'));
  return (
    <section className="card c5">
      <h2>{t('tests.over')}</h2>
      <ul className="list">
        {tested.map(({ test, name, figures: { kept, missing }, outcome }) => {
          if (outcome === 'pending') return null;
          const { icon, tone, label } = RESULT[outcome];
          return (
            <li key={test.id}>
              <div className="row"><h3><Link to={pageOf(test)}>{name}</Link></h3><span className={`chip ${tone}`}><Icon name={icon} />{t(label)}</span></div>
              {/* With costs nobody knows, what was kept is less than it says. */}
              {missing.length === 0 && <p className={`num ${outcome === 'lost' ? 'neg' : ''}`}>{pesos(kept, i18n)}</p>}
            </li>
          );
        })}
      </ul>
      <p className="muted small">{judged.length < ENOUGH ? t('tests.early', { n: judged.length }) : t('tests.right', { n: judged.length, right: judged.filter(({ outcome }) => outcome === 'won').length })}</p>
    </section>
  );
}

/** The tests of the radar: those that still need something, and how the others went. */
export function TestsList({ tested }: { tested: readonly Tested[] }) {
  const { t } = useI18n();
  const now = underWay(tested);
  const over = tested.filter(({ phase }) => phase === 'finished');
  return (
    <>
      <section className="card bleed c7">
        <h2>{t('tests.now')}</h2>
        {now.length === 0 ? <p>{t('tests.quiet')}</p> : <ul className="list">{now.map((one) => <TestLine key={one.test.id} tested={one} />)}</ul>}
      </section>
      {over.length > 0 && <Over tested={over} />}
    </>
  );
}
