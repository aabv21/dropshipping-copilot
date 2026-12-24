import type { ReactNode, RefObject } from 'react';
import { Link } from 'react-router';

import { perSale } from '../../supabase/functions/_shared/decision/money.ts';
import { PART_MAX, type Score, type ScorePart } from '../../supabase/functions/_shared/decision/score.ts';
import { ENOUGH_SCORE, type Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { useI18n } from '../i18n/index.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';
import type { Step } from './steps.ts';
import type { Check } from './useChecks.ts';
import { countryName, HERE, inSentence, pesos, signed } from './words.ts';

export const LOOK: Record<Verdict['key'], { icon: IconName; tone: string }> = {
  test: { icon: 'check', tone: 'pos' }, promising: { icon: 'star', tone: '' }, wait: { icon: 'clock', tone: '' }, discard: { icon: 'cross', tone: 'neg' }, missing: { icon: 'ask', tone: '' },
};
/** While data is missing, or it isn't wanted, the score would only confuse. */
export const hasScore = ({ key }: Verdict) => key !== 'missing' && key !== 'discard';

/** The answer in a word, for a list. */
export function VerdictChip({ verdict: { key } }: { verdict: Pick<Verdict, 'key'> }) {
  const { t } = useI18n();
  return <span className={`chip ${LOOK[key].tone}`}><Icon name={LOOK[key].icon} />{t(`verdict.${key}`)}</span>;
}

const BARS = { weak: 1, medium: 2, strong: 3 } as const;
/** How solid what we know is: three bars and a word, never bars alone. */
export function Level({ evidence }: { evidence: Verdict['evidence'] }) {
  const { t } = useI18n();
  return <span className="tag level"><span aria-hidden="true">{[1, 2, 3].map((bar) => <i key={bar} className={bar <= BARS[evidence] ? 'on' : ''} />)}</span>{t(`level.${evidence}`)}</span>;
}

/** Why it is that answer, in a sentence. */
export function useWhy(check: Check, verdict: Verdict, steps: readonly Step[]): string {
  const i18n = useI18n();
  const { t } = i18n;
  const amount = (minor: number) => ({ amount: pesos(minor, i18n) });
  switch (verdict.key) {
    case 'test': return t('why.test');
    case 'promising': return verdict.maxCost === null ? t('why.promising') : t('why.promising.cost', amount(verdict.maxCost));
    case 'discard': return verdict.why === 'unwanted' ? t('why.unwanted', { niche: t(`niche.${check.niche}`) }) : t(check.costs.cost === null ? 'why.loses.free' : 'why.loses', amount(-perSale(verdict.lines, 0).kept));
    case 'wait': return verdict.why === 'score' ? t('why.score', { n: ENOUGH_SCORE }) : t(verdict.why === 'permit' ? 'why.permit' : 'why.money');
    case 'missing': {
      const done = steps.filter(({ state }) => state === 'done').length;
      if (steps.some(({ state }) => state === 'old')) return t('why.old');
      if (done < steps.length) return done === 0 ? t('why.new') : t('why.steps', { n: done });
      return verdict.why === 'price' ? t('why.alone', { country: countryName(HERE, i18n) }) : t('why.weak', { country: inSentence(check.origin, i18n) });
    }
  }
}

/** The question of the page and its answer. On a computer, what to do next goes beside it. `children` is what can be done with that answer. */
export function Answer({ check, verdict, steps, title, children }: { check: Check; verdict: Verdict; steps: readonly Step[]; title: RefObject<HTMLHeadingElement | null>; children?: ReactNode }) {
  const { t } = useI18n();
  const { icon, tone } = LOOK[verdict.key];
  // Everything was looked at and nobody sells it: only the person can say a price.
  const isAlone = verdict.key === 'missing' && verdict.why === 'price' && steps.every(({ state }) => state === 'done');
  return (
    <section className={`card bleed ${verdict.key === 'wait' && verdict.why === 'score' ? '' : 'c5'}`}>
      <h2 ref={title} tabIndex={-1}>{t('ask.worth')}</h2>
      <p className={`hero answer ${tone}`}><Icon name={icon} />{t(`verdict.${verdict.key}`)}</p>
      <p>{useWhy(check, verdict, steps)}</p>
      <p className="marksof"><Level evidence={verdict.evidence} />{hasScore(verdict) && <span className="tag">{t('score.of', { n: verdict.score.total })}</span>}</p>
      {isAlone && <div className="actions"><Link className="btn primary" to="?open=numbers" preventScrollReset>{t('money.fill')}</Link></div>}
      {verdict.key === 'discard' && verdict.why === 'unwanted' && <div className="actions"><Link className="btn" to="/more?open=profile">{t('why.unwanted.go')}</Link></div>}
      {children}
    </section>
  );
}

const PARTS = Object.keys(PART_MAX) as ScorePart[];

/** Where the points come from. */
export function ScoreCard({ check, score }: { check: Check; score: Score }) {
  const i18n = useI18n();
  const { t } = i18n;
  const country = { demand: inSentence(check.origin, i18n), gap: countryName(HERE, i18n) };
  return (
    <section className="card c5">
      <h2>{t('score.why', { n: score.total })}</h2>
      <ul className="list">
        {PARTS.map((part) => (
          <li key={part}>
            <div className="row"><h3>{t(`score.${part}`, part === 'demand' || part === 'gap' ? { country: country[part] } : {})}</h3><span className="num">{t('score.part', { n: score.parts[part], max: PART_MAX[part] })}</span></div>
            <div className="bar" aria-hidden="true">{score.parts[part] > 0 && <span data-part="product" style={{ width: `${String((score.parts[part] / PART_MAX[part]) * 100)}%` }} />}</div>
            <p className="muted small">{t(part === 'gap' && score.capped ? 'score.gap.capped' : `score.${part}.what`)}</p>
          </li>
        ))}
        {score.learned !== 0 && <li><div className="row"><h3>{t('score.learned')}</h3><span className="num">{signed(score.learned, i18n)}</span></div></li>}
      </ul>
      <p className="muted small">{t('score.what')}</p>
    </section>
  );
}
