import { useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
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
import { stepsOf } from './steps.ts';
import { type Check, useChecks, useWriteCheck } from './useChecks.ts';
import { type Judge, useJudge } from './useJudge.ts';
import type { Own } from './useOwnFigures.ts';
import { usePhoto, useWritePhoto } from './usePhoto.ts';

/** The photo of a product, where it can be taken away. */
function Photo({ id, image }: { id: string; image: string | null }) {
  const { t } = useI18n();
  const { removePhoto } = useWritePhoto();
  const { busy, error, run } = useTask<MessageKey>();
  const [isGone, setIsGone] = useState(false);
  if (image === null) return isGone && <p ref={focusHere} tabIndex={-1}>{t('camera.removed')}</p>;
  return (
    <div className="said">
      <img className="shot" src={image} alt={t('camera.yours')} />
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="button" className="btn" aria-disabled={busy} onClick={() => { void run(async () => {
        const failure = await removePhoto(id);
        setIsGone(failure === null);
        return failure;
      }); }}>{t('camera.remove')}</button></div>
    </div>
  );
}

function Checked({ check, last, judge, own }: { check: Check; last: Check | undefined; judge: Judge; own: Own }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const { describe } = useWriteCheck();
  const { data: photo = null } = usePhoto(check.id);
  const answer = useRef<HTMLHeadingElement>(null);
  const verdict = judge(check);
  const steps = stepsOf(check, dayOf(new Date()));
  const panel = params.get('open');
  const close = () => { setParams({}, { replace: true, preventScrollReset: true }); };
  return (
    <>
      <header className="top">
        <div className="named">
          {photo !== null && <img src={photo} alt="" />}
          <h1>{check.name}</h1>
        </div>
        <div className="actions">
          <Link className="btn quiet" to="?open=details" preventScrollReset><Icon name="edit" />{t('add.edit')}</Link>
          {check.dismissed === null && <Link className="btn quiet" to="?open=dismiss" preventScrollReset><Icon name="cross" />{t('dismiss.go')}</Link>}
        </div>
      </header>
      {check.dismissed !== null && <section className="card"><Dismissed check={check} onBack={() => { answer.current?.focus(); }} /></section>}
      <Answer check={check} verdict={verdict} steps={steps} title={answer} />
      {isMoney(verdict) && <MoneyCard check={check} verdict={verdict} own={own} />}
      {verdict.key === 'wait' && verdict.why === 'permit' && <PermitCard check={check} answer={answer} />}
      <Guide check={check} steps={steps} answer={answer} wide={verdict.key === 'discard' && verdict.why === 'loses'} />
      {hasScore(verdict) && <ScoreCard check={check} score={verdict.score} />}
      {panel === 'numbers' && <NumbersSheet check={check} last={last} judge={judge} own={own} onClose={close} />}
      {panel === 'message' && <MessageSheet check={check} onClose={close} />}
      {panel === 'dismiss' && check.dismissed === null && <DismissSheet check={check} onDone={() => { void navigate('/radar'); }} onClose={close} />}
      {panel === 'details' && (
        <Sheet title={t('add.edit.title')} onClose={close}>
          <DescribeForm now={check} submit="order.save" onSave={async (described) => {
            const failure = await describe(check.id, described);
            if (failure === null) close();
            return failure;
          }} />
          <Photo id={check.id} image={photo} />
        </Sheet>
      )}
    </>
  );
}

/** One product, from the first search to the answer. */
export function ProductScreen() {
  const { t } = useI18n();
  const { id } = useParams();
  const checks = useChecks();
  const judging = useJudge();
  const check = checks.data?.find((one) => one.id === id);
  const last = checks.data?.find((one) => one.id !== id && one.costs.price !== null && one.costs.shipping !== null);
  return (
    <>
      <nav aria-label={t('nav.radar')}><Link className="btn quiet" to="/radar"><Icon name="back" />{t('radar.back')}</Link></nav>
      <DataNotice query={checks} />
      {check !== undefined && judging !== undefined && <Checked key={check.id} check={check} last={last} judge={judging.judge} own={judging.own} />}
      {check === undefined && checks.data !== undefined && <section className="card"><h1>{t('radar.missing')}</h1></section>}
    </>
  );
}
