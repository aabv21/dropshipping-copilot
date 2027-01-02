import { useRef } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { forYou, type Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { useBudget } from '../budget/useBudget.ts';
import { dayName, dayOf, moveMonth } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { TestsList } from '../trials/TestsList.tsx';
import { useTested } from '../trials/useTested.ts';
import { useTests } from '../trials/useTests.ts';
import { sayTests } from '../trials/words.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { hasScore, Level, VerdictChip } from './Answer.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { Dismissed } from './Dismiss.tsx';
import { ENOUGH_TO_FILTER, type Filters as Chosen, filtersIn, passes } from './filters.ts';
import { Filters } from './Filters.tsx';
import { IdeaLists, IdeaSources, PasteSheet } from './Ideas.tsx';
import { compareLists, isAbroad, PAGES } from './ideas.ts';
import { type Step, stepsOf } from './steps.ts';
import { type Check, useChecks, useWriteCheck } from './useChecks.ts';
import { useIdeas } from './useIdeas.ts';
import { type Judge, useJudge } from './useJudge.ts';
import { isSettled } from './useOwnFigures.ts';
import { countryName, pesos, sayPlaces } from './words.ts';

/** What to do next with a product, and where. */
function nextOf(verdict: Verdict, steps: readonly Step[]): { label: MessageKey; to?: string } {
  switch (verdict.key) {
    case 'test': return { label: 'camp.go', to: '/ads' };
    case 'promising': return verdict.maxCost === null ? { label: 'money.fill', to: '?open=numbers' } : { label: 'next.cost', to: '?open=message' };
    case 'wait': return { label: verdict.why === 'permit' ? 'next.permit' : verdict.why === 'money' ? 'next.change' : 'next.why' };
    case 'discard': return { label: 'next.why' };
    case 'missing': return { label: steps.every(({ state }) => state === 'todo') ? 'add.start' : steps.some(({ state }) => state !== 'done') ? 'next.go' : 'next.missing' };
  }
}

function Product({ check, verdict, isNow }: { check: Check; verdict: Verdict; isNow: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const today = dayOf(new Date());
  const steps = stepsOf(check, today);
  const done = steps.filter(({ state }) => state === 'done').length;
  const { there, here } = sayPlaces(check, today, i18n);
  const { label, to = '' } = nextOf(verdict, steps);
  const page = `/radar/${check.id}`;
  return (
    <li className="product">
      {hasScore(verdict) ? <p className="score"><strong className="figure num">{verdict.score.total}</strong> <span className="muted small">{t('score.out')}</span></p> : <span className="score" aria-hidden="true" />}
      <div className="said">
        <h3><Link to={page}>{check.name}</Link></h3>
        <p className="marksof"><VerdictChip verdict={verdict} />{isNow && <span className="chip now">{t('radar.now')}</span>}</p>
        <dl className="pair">
          <div><dt>{countryName(check.origin, i18n)}</dt><dd>{there}</dd></div>
          <div><dt>{t('radar.here')}</dt><dd>{here}</dd></div>
        </dl>
        <div className="row">
          <p className="marksof"><Level evidence={verdict.evidence} />{verdict.key === 'missing' && done > 0 && done < steps.length && <span className="muted small">{t('why.steps', { n: done })}</span>}</p>
          <Link className="btn" to={`${page}${to}`} aria-label={t('guide.which', { do: t(label), step: check.name })}>{t(label)}</Link>
        </div>
      </div>
    </li>
  );
}

/** From last to first, for products with the same score. */
const CLOSER = ['discard', 'missing', 'wait', 'promising', 'test'];
/** The best scores first, then those with no answer yet, and at the end what isn't worth it. */
const placeOf = (verdict: Verdict) => (hasScore(verdict) ? verdict.score.total * CLOSER.length : 0) + CLOSER.indexOf(verdict.key);

function Yours({ checks, judge, hasTests, chosen, onChoose }: { checks: readonly Check[]; judge: Judge; hasTests: boolean; chosen: Chosen; onChoose: (chosen: Record<string, string>) => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const month = dayOf(new Date()).slice(0, 7);
  // Undefined while what was spent isn't known: then nothing is said about it.
  const left = useBudget();
  const products = checks.map((check) => ({ id: check.id, check, verdict: judge(check) })).sort((a, b) => placeOf(b.verdict) - placeOf(a.verdict));
  // The best of all of them, and not of the ones in sight.
  const now = forYou(products, left?.tests ?? 0);
  const shown = products.filter(({ check, verdict }) => passes(chosen, check, verdict));
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <section className="card bleed c7">
      <h2 ref={title} tabIndex={-1}>{t('radar.yours')}</h2>
      {products.length === 0 ? <p>{t(hasTests ? 'radar.none.tests' : 'radar.none')}</p> : (
        <>
          {left === null && <div className="row"><p>{t('budget.missing')}</p><Link className="btn" to="/more?open=budget">{t('budget.set')}</Link></div>}
          {left && (
            <p>
              {left.tests === 0
                ? `${t('radar.broke', { free: pesos(Math.max(0, left.free), i18n), loss: pesos(left.loss, i18n) })} ${t('radar.broke.when', { day: dayName(`${moveMonth(month, 1)}-01`, locale) })}`
                : `${t('budget.fits')} ${sayTests(left, i18n)}.`}
            </p>
          )}
          {(products.length >= ENOUGH_TO_FILTER || Object.keys(chosen).length > 0) && <Filters checks={checks} chosen={chosen} shown={shown.length} title={title} onChoose={onChoose} />}
          <ul className="list">{shown.map(({ id, check, verdict }) => <Product key={id} check={check} verdict={verdict} isNow={now.has(id)} />)}</ul>
          <p className="muted small">{t('score.what')}</p>
        </>
      )}
    </section>
  );
}

function PutAside({ checks }: { checks: readonly Check[] }) {
  const { t } = useI18n();
  const title = useRef<HTMLHeadingElement>(null);
  return (
    <section className="card bleed c7">
      <h2 ref={title} tabIndex={-1}>{t('radar.dismissed')}</h2>
      {checks.length === 0 ? <p>{t('radar.dismissed.none')}</p> : (
        <ul className="list">
          {checks.map((check) => (
            <li key={check.id}>
              <h3><Link to={`/radar/${check.id}`}>{check.name}</Link></h3>
              <Dismissed check={check} label={t('guide.which', { do: t('dismiss.undo'), step: check.name })} onBack={() => { title.current?.focus(); }} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const ANSWERS = ['test', 'promising', 'wait', 'discard', 'missing'] as const;
function Answers() {
  const { t } = useI18n();
  return (
    <section className="card c5">
      <h2>{t('answers.title')}</h2>
      <ul className="list">{ANSWERS.map((key) => <li key={key}><p><VerdictChip verdict={{ key }} /></p><p className="muted">{t(`answers.${key}`)}</p></li>)}</ul>
    </section>
  );
}

/** Every product the person is thinking of selling, which to go for first, and the way to add another. */
export function RadarScreen() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const checks = useChecks();
  const judging = useJudge();
  const { start } = useWriteCheck();
  const tests = useTests();
  const { tested = [], query } = useTested();
  const lists = useIdeas();
  const all = checks.data ?? [];
  // One that was tested isn't one more to go for: it is in the list of the tests, with how it went.
  const wasTested = new Set(tests.data?.map(({ product_id }) => product_id));
  const yours = all.filter(({ id, dismissed }) => dismissed === null && !wasTested.has(id));
  const aside = all.filter(({ dismissed }) => dismissed !== null);
  const list = params.get('list');
  const isAside = list === 'dismissed';
  const isTests = list === 'tests';
  const isIdeas = list === 'ideas';
  const isFirst = checks.data?.length === 0;
  const compared = compareLists(lists.data ?? []);
  const page = PAGES.find((one) => one === params.get('page'));
  const idea = params.get('idea');
  const closeTo = (next: Record<string, string>) => { setParams(next, { replace: true, preventScrollReset: true }); };
  const chosen = filtersIn(params);
  const close = () => { closeTo(isIdeas ? { list: 'ideas' } : chosen); };

  const form = (
    <DescribeForm now={idea === null ? undefined : page !== undefined && isAbroad(page) ? { name: '', nameThere: idea, niche: null } : { name: idea, nameThere: null, niche: null }} submit="add.start" onSave={async (described) => {
      const started = await start(described);
      if ('error' in started) return started.error;
      await navigate(`/radar/${started.id}`);
      return null;
    }} />
  );
  const camera = (
    <>
      <p className="or muted">{t('signin.or')}</p>
      <Link className="btn" to="/camera"><Icon name="camera" />{t('camera.take')}</Link>
    </>
  );
  const tab = (to: string, label: MessageKey, n: number, isHere: boolean) => <Link to={to} aria-current={isHere ? 'page' : undefined}>{t('radar.count', { list: t(label), n })}</Link>;
  return (
    <>
      <header className="top">
        <h1>{t('nav.radar')}</h1>
        {all.length > 0 && <Link className="btn primary" to={`?${new URLSearchParams({ ...chosen, open: 'new' }).toString()}`} preventScrollReset><Icon name="plus" />{t('empty.check')}</Link>}
      </header>
      <DataNotice query={checks.data === undefined ? checks : isIdeas ? lists : wasTested.size > 0 ? query : checks} />
      {isFirst && !isIdeas && (
        <>
          <section className="card bleed c7">
            <h2 className="lead">{t('add.title')}</h2>
            <p>{t('add.why')}</p>
            {form}
            {camera}
          </section>
          <Answers />
        </>
      )}
      {(isIdeas || compared.length > 0 || (!isFirst && (isAside || aside.length > 0 || tested.length > 0))) && (
        <nav className="tabs" aria-label={t('nav.radar')}>
          {tab('/radar', 'radar.yours', yours.length, !isAside && !isTests && !isIdeas)}
          {tab('/radar?list=ideas', 'ideas.tab', compared.flatMap(({ ideas }) => ideas.filter(({ since }) => since === null)).length, isIdeas)}
          {tested.length > 0 && tab('/radar?list=tests', 'radar.tests', tested.length, isTests)}
          {(isAside || aside.length > 0) && tab('/radar?list=dismissed', 'radar.dismissed', aside.length, isAside)}
        </nav>
      )}
      {isIdeas && checks.data !== undefined && lists.data !== undefined && <IdeaLists compared={compared} checks={all} />}
      {!isIdeas && all.length > 0 && (isTests ? tested.length > 0 && <TestsList tested={tested} /> : isAside ? <PutAside checks={aside} /> : judging !== undefined && isSettled(tests) && <Yours checks={yours} judge={judging.judge} hasTests={wasTested.size > 0} chosen={chosen} onChoose={(next) => { closeTo(Object.fromEntries(Object.entries(next).filter(([, value]) => value !== ''))); }} />)}
      <IdeaSources isFirst={all.length === 0 && !isIdeas} />
      {params.get('open') === 'new' && (all.length > 0 || isIdeas) && <Sheet title={t('empty.check')} onClose={close}>{form}{idea === null && camera}</Sheet>}
      {params.get('open') === 'paste' && lists.data !== undefined && <PasteSheet lists={lists.data} page={page} onDone={() => { closeTo({ list: 'ideas' }); }} onClose={close} />}
    </>
  );
}
