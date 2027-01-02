import { type ReactNode, useRef, useState } from 'react';
import { Link, NavLink, useNavigate, useParams, useSearchParams } from 'react-router';

import { AdsTab } from '../campaigns/AdsTab.tsx';
import { useCampaigns } from '../campaigns/useCampaign.ts';
import { dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { LearnedCard } from '../lessons/LearnedCard.tsx';
import { useProfile } from '../profile/useProfile.ts';
import { StartSheet } from '../trials/StartSheet.tsx';
import { TestScreen } from '../trials/TestScreen.tsx';
import { type TestRow, useTests } from '../trials/useTests.ts';
import { WrongSheet } from '../trials/WrongSheet.tsx';
import { DataNotice } from '../ui/DataNotice.tsx';
import { FilePicker } from '../ui/FilePicker.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { Answer, hasScore, ScoreCard } from './Answer.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { Dismissed, DismissSheet } from './Dismiss.tsx';
import { Guide } from './Guide.tsx';
import { MessageSheet } from './MessageSheet.tsx';
import { isMoney, MoneyCard } from './Money.tsx';
import { NumbersSheet } from './NumbersSheet.tsx';
import { PermitCard } from './Permit.tsx';
import { shrink } from './photo.ts';
import { stepsOf } from './steps.ts';
import { type Check, useChecks, useWriteCheck } from './useChecks.ts';
import { type Judging, useJudge } from './useJudge.ts';
import { isSettled } from './useOwnFigures.ts';
import { usePhoto, useWritePhoto } from './usePhoto.ts';

/** The photo of a product, where it can be put and taken away. */
function Photo({ id, image }: { id: string; image: string | null }) {
  const { t } = useI18n();
  const { savePhoto, removePhoto } = useWritePhoto();
  const { busy, error, run } = useTask<MessageKey>();
  /** Whether something was just done here: the button that did it is gone, and the focus goes to what took its place. */
  const [isDone, setIsDone] = useState(false);
  const change = (write: () => Promise<MessageKey | null>) => {
    void run(async () => {
      const failure = await write();
      setIsDone(failure === null);
      return failure;
    });
  };
  const put = async (file: File) => {
    const small = await shrink(file).catch(() => null);
    return small === null ? 'camera.wrong' : savePhoto(id, small);
  };
  return (
    <div className="said">
      {image !== null && <img className="shot" src={image} alt={t('camera.yours')} />}
      {image === null && isDone && <p ref={focusHere} tabIndex={-1}>{t('camera.removed')}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {image === null ? <FilePicker className="btn" accept="image/*" onTake={(file) => { change(() => put(file)); }}><Icon name="camera" />{t('camera.put')}</FilePicker>
          : <button ref={isDone ? focusHere : undefined} type="button" className="btn" aria-disabled={busy} onClick={() => { change(() => removePhoto(id)); }}>{t('camera.remove')}</button>}
      </div>
    </div>
  );
}

/** The product and, once it was tested, its parts: how the test goes, which of its ads sells, and what was found out before. `shown` is the test on the page, if it isn't the last one. */
function Top({ check, tests, shown = tests[0], children }: { check: Check; tests: readonly TestRow[]; shown?: TestRow | undefined; children?: ReactNode }) {
  const { t } = useI18n();
  const { data: photo = null } = usePhoto(check.id);
  const { data: campaigns = [] } = useCampaigns();
  const which = shown === tests[0] ? '' : `?test=${shown?.id ?? ''}`;
  return (
    <>
      <header className="top">
        <div className="named">
          {photo !== null && <img src={photo} alt="" />}
          <h1>{check.name}</h1>
        </div>
        {children}
      </header>
      {tests.length > 0 && (
        <nav className="tabs" aria-label={check.name}>
          <NavLink to={`/radar/${check.id}${which}`} end>{t('test.tab')}</NavLink>
          {campaigns.some(({ id }) => id === shown?.id) && <NavLink to={`/radar/${check.id}/results${which}`}>{t('camp.tab')}</NavLink>}
          <NavLink to={`/radar/${check.id}/check`}>{t('check.tab')}</NavLink>
        </nav>
      )}
    </>
  );
}

function Checked({ check, last, judging: { judge, own, learnedOf, without }, tests }: { check: Check; last: Check | undefined; judging: Judging; tests: readonly TestRow[] }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { describe } = useWriteCheck();
  const { data: photo } = usePhoto(check.id);
  const { data: profile } = useProfile();
  const answer = useRef<HTMLHeadingElement>(null);
  const verdict = judge(check);
  const today = dayOf(new Date());
  const steps = stepsOf(check, today);
  // One at a time, and a second one can't begin on the same day: that one goes on.
  const canStart = check.dismissed === null && !tests.some(({ stopped_on, started_on }) => stopped_on === null || started_on === today);
  const panel = params.get('open');
  const close = () => { setParams({}, { replace: true, preventScrollReset: true }); };
  return (
    <>
      <Top check={check} tests={tests}>
        <div className="actions">
          <Link className="btn quiet" to="?open=details" preventScrollReset><Icon name="edit" />{t('add.edit')}</Link>
          {check.dismissed === null && <Link className="btn quiet" to="?open=dismiss" preventScrollReset><Icon name="cross" />{t('dismiss.go')}</Link>}
        </div>
      </Top>
      {check.dismissed !== null && <section className="card"><Dismissed check={check} onBack={() => { answer.current?.focus(); }} /></section>}
      <Answer check={check} verdict={verdict} steps={steps} title={answer}>
        {check.dismissed === null && (canStart || verdict.key !== 'missing') && (
          <div className="actions">
            {canStart && verdict.key === 'test' && <Link className="btn primary" to={`/radar/${check.id}/ads`}>{t('camp.go')}</Link>}
            {canStart && <Link className={`btn ${verdict.key === 'test' || verdict.key === 'wait' ? '' : 'quiet'}`} to="?open=start" preventScrollReset>{t(verdict.key === 'test' ? 'camp.have' : 'start.anyway')}</Link>}
            {verdict.key !== 'missing' && <Link className="btn quiet" to="?open=wrong" preventScrollReset>{t('wrong.go')}</Link>}
          </div>
        )}
      </Answer>
      {isMoney(verdict) && <MoneyCard check={check} verdict={verdict} own={own} />}
      {verdict.key === 'wait' && verdict.why === 'permit' && <PermitCard check={check} answer={answer} />}
      <LearnedCard learned={learnedOf(check)} verdict={verdict} without={without(check)} price={check.costs.price} />
      <Guide check={check} steps={steps} answer={answer} wide={verdict.key === 'discard' && verdict.why === 'loses'} />
      {hasScore(verdict) && <ScoreCard check={check} score={verdict.score} />}
      {panel === 'numbers' && <NumbersSheet check={check} last={last} judge={judge} own={own} experience={profile?.experience ?? null} onClose={close} />}
      {panel === 'message' && <MessageSheet check={check} onClose={close} />}
      {panel === 'dismiss' && check.dismissed === null && <DismissSheet check={check} onDone={() => { void navigate('/radar'); }} onClose={close} />}
      {panel === 'start' && canStart && profile !== undefined && <StartSheet check={check} verdict={verdict} own={own} profile={profile} onClose={close} onDone={() => { void navigate(`/radar/${check.id}`, { replace: true }); }} />}
      {panel === 'wrong' && <WrongSheet check={check} verdict={verdict} onClose={close} />}
      {panel === 'details' && (
        <Sheet title={t('add.edit.title')} onClose={close}>
          <DescribeForm now={check} submit="order.save" onSave={async (described) => {
            const failure = await describe(check.id, described);
            if (failure === null) close();
            return failure;
          }} />
          {photo !== undefined && <Photo id={check.id} image={photo} />}
        </Sheet>
      )}
    </>
  );
}

/** One product, from the first search to the answer, and then its tests. Once there is one it goes first, and `part` asks for another one. */
export function ProductScreen({ part }: { part?: 'check' | 'results' }) {
  const { t } = useI18n();
  const { id } = useParams();
  const [params] = useSearchParams();
  const checks = useChecks();
  const tests = useTests();
  const judging = useJudge();
  const check = checks.data?.find((one) => one.id === id);
  const last = checks.data?.find((one) => one.id !== id && one.costs.price !== null && one.costs.shipping !== null);
  const mine = (tests.data ?? []).filter(({ product_id }) => product_id === id);
  const test = mine.find((one) => one.id === params.get('test')) ?? mine[0];
  const showsTest = part !== 'check' && check !== undefined && test !== undefined;
  return (
    <>
      <nav aria-label={t('nav.radar')}><Link className="btn quiet" to="/radar"><Icon name="back" />{t('radar.back')}</Link></nav>
      {!showsTest && <DataNotice query={checks.data !== undefined && tests.isError ? tests : checks} />}
      {showsTest && <Top check={check} tests={mine} shown={test} />}
      {showsTest && (part === 'results' ? <AdsTab key={test.id} id={test.id} /> : <TestScreen key={test.id} id={test.id} />)}
      {!showsTest && check !== undefined && judging !== undefined && isSettled(tests) && <Checked key={check.id} check={check} last={last} judging={judging} tests={mine} />}
      {check === undefined && checks.data !== undefined && <section className="card"><h1>{t('radar.missing')}</h1></section>}
    </>
  );
}
