import { type RefObject, useEffect, useRef, useState } from 'react';

import { FRESH_DAYS } from '../../supabase/functions/_shared/decision/facts.ts';
import { dayOf, dayShort } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { OutLink } from '../ui/OutLink.tsx';
import { searchLinks } from './links.ts';
import { PermitSaid } from './Permit.tsx';
import { FORMS } from './StepForms.tsx';
import { type Step, type StepId, STEPS } from './steps.ts';
import type { Check } from './useChecks.ts';
import { countryName, HERE, sayStep } from './words.ts';

function StepLinks({ check, id }: { check: Check; id: StepId }) {
  const i18n = useI18n();
  const { t } = i18n;
  const links = searchLinks(check);
  const labels = {
    trends_origin: `Google Trends, ${countryName(check.origin, i18n)}`, trends_here: `Google Trends, ${countryName(HERE, i18n)}`,
    amazon: 'Amazon', tiktok: 'TikTok', offers_here: 'Mercado Libre', ads_here: t('step.ads.link'),
  };
  return STEPS[id].map((source) => <OutLink key={source} to={links[source]}>{labels[source]}</OutLink>);
}

/** The steps to find out about a product, one open at a time, and what was seen in those already done. `answer` takes the focus after the last one. */
export function Guide({ check, steps, answer, wide = false }: { check: Check; steps: readonly Step[]; answer: RefObject<HTMLElement | null>; wide?: boolean }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const today = dayOf(new Date());
  const [asked, setAsked] = useState<StepId | null>(null);
  const [skipped, setSkipped] = useState<readonly StepId[]>([]);
  const left = steps.filter(({ state }) => state !== 'done');
  const open = asked ?? left.find(({ id }) => !skipped.includes(id))?.id;

  // The step the person was in is gone, so the focus goes to what takes its place. Not when the page opens.
  const title = useRef<HTMLHeadingElement>(null);
  const hasMoved = useRef(false);
  const go = (to: StepId | null) => {
    hasMoved.current = true;
    setAsked(to);
  };
  useEffect(() => {
    if (!hasMoved.current) return;
    hasMoved.current = false;
    (title.current ?? answer.current)?.focus();
  }, [open, answer]);

  const daysAgo = (day: string) => Math.round((Date.parse(today) - Date.parse(day)) / 86_400_000);
  return (
    <section className={`card ${wide ? '' : 'c7'}`}>
      <div className="row">
        <h2>{t(left.length === 0 ? 'guide.done' : 'guide.title')}</h2>
        {left.length > 0 && <span className="muted">{t('guide.count', { n: steps.length - left.length })}</span>}
      </div>
      {left.length > 0 && <p className="muted">{t('guide.why')}</p>}
      <ol className="steps">
        {steps.map(({ id, state, day }) => {
          const name = t(`step.${id}`);
          const isDone = state === 'done';
          const Form = FORMS[id];
          const tooOld = state === 'old' && <p>{t('guide.old', { n: daysAgo(day ?? today), max: FRESH_DAYS })}</p>;
          const opens = (action: 'guide.change' | 'guide.again' | 'guide.do') => (
            <button type="button" className={`btn ${action === 'guide.change' ? 'quiet' : ''}`} aria-label={t('guide.which', { do: t(action), step: name })} onClick={() => { go(id); }}>{t(action)}</button>
          );
          if (open === id) {
            const isLast = left.length === 1 && !isDone;
            return (
              <li key={id}>
                <h3 ref={title} tabIndex={-1}>{name}</h3>
                {tooOld}
                <p className="muted">{t(`step.${id}.how`)}</p>
                {id !== 'about' && <div className="actions"><StepLinks check={check} id={id} /></div>}
                <Form check={check} onDone={() => { go(null); }} buttons={(busy) => (
                  <>
                    <button type="submit" className="btn primary" aria-disabled={busy}>{t(isDone ? 'guide.save.one' : isLast ? 'guide.save.last' : 'guide.save')}</button>
                    <button type="button" className="btn quiet" onClick={() => {
                      if (!isDone) setSkipped([...skipped, id]);
                      go(null);
                    }}>{t(isDone ? 'guide.leave' : 'guide.skip')}</button>
                  </>
                )} />
              </li>
            );
          }
          return (
            <li key={id} className={isDone ? 'done' : ''}>
              <h3>{name}</h3>
              {state === 'todo' && <><p className="muted">{t(`step.${id}.how`)}</p><div className="actions">{opens('guide.do')}</div></>}
              {state === 'old' && <>{tooOld}<div className="actions">{opens('guide.again')}</div></>}
              {isDone && (
                <>
                  <p>{sayStep(id, check, today, i18n)}</p>
                  {id === 'about' && check.answers.brand === 'yes' && <p className="aside">{t('q.brand.warn')}</p>}
                  {id === 'about' && <PermitSaid check={check} answer={answer} />}
                  {day !== null && <p className="muted small">{t('guide.seen', { day: dayShort(day, locale) })}</p>}
                  <div className="actions"><StepLinks check={check} id={id} />{opens('guide.change')}</div>
                </>
              )}
            </li>
          );
        })}
      </ol>
    </section>
  );
}
