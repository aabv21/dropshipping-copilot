import { useRef } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';

import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Answer, hasScore, ScoreCard } from './Answer.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { Guide } from './Guide.tsx';
import { stepsOf } from './steps.ts';
import { type Check, useChecks, useWriteCheck } from './useChecks.ts';
import { useJudge } from './useJudge.ts';

function Checked({ check }: { check: Check }) {
  const { t } = useI18n();
  const [params, setParams] = useSearchParams();
  const { describe } = useWriteCheck();
  const answer = useRef<HTMLHeadingElement>(null);
  const verdict = useJudge()(check);
  const steps = stepsOf(check, dayOf(new Date()));
  const close = () => { setParams({}, { replace: true, preventScrollReset: true }); };
  return (
    <>
      <header className="top">
        <h1>{check.name}</h1>
        <Link className="btn quiet" to="?open=details" preventScrollReset><Icon name="edit" />{t('add.edit')}</Link>
      </header>
      <Answer check={check} verdict={verdict} steps={steps} title={answer} />
      <Guide check={check} steps={steps} answer={answer} />
      {hasScore(verdict) && <ScoreCard check={check} score={verdict.score} />}
      {params.get('open') === 'details' && (
        <Sheet title={t('add.edit.title')} onClose={close}>
          <DescribeForm now={check} submit="order.save" onSave={async (described) => {
            const failure = await describe(check.id, described);
            if (failure === null) close();
            return failure;
          }} />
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
  const check = checks.data?.find((one) => one.id === id);
  return (
    <>
      <nav aria-label={t('nav.radar')}><Link className="btn quiet" to="/radar"><Icon name="back" />{t('radar.back')}</Link></nav>
      <DataNotice query={checks} />
      {check !== undefined && <Checked key={check.id} check={check} />}
      {check === undefined && checks.data !== undefined && <section className="card"><h1>{t('radar.missing')}</h1></section>}
    </>
  );
}
