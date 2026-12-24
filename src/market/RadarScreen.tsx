import { Link, useNavigate } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { VerdictChip } from './Answer.tsx';
import { DescribeForm } from './DescribeForm.tsx';
import { useChecks, useWriteCheck } from './useChecks.ts';
import { useJudge } from './useJudge.ts';

/** Every product the person is thinking of selling, and the way to add another. */
export function RadarScreen() {
  const { t } = useI18n();
  const navigate = useNavigate();
  const checks = useChecks();
  const judging = useJudge();
  const { start } = useWriteCheck();
  return (
    <>
      <h1>{t('nav.radar')}</h1>
      <DataNotice query={checks} />
      <section className="card bleed c7">
        <h2 className="lead">{t('add.title')}</h2>
        <p>{t('add.why')}</p>
        <DescribeForm submit="add.start" onSave={async (described) => {
          const started = await start(described);
          if ('error' in started) return started.error;
          await navigate(`/radar/${started.id}`);
          return null;
        }} />
      </section>
      {checks.data !== undefined && checks.data.length > 0 && judging !== undefined && (
        <section className="card c5">
          <h2>{t('radar.yours')}</h2>
          <ul className="list">
            {checks.data.map((check) => <li key={check.id}><div className="row"><Link to={`/radar/${check.id}`}><strong>{check.name}</strong></Link><VerdictChip verdict={judging.judge(check)} /></div></li>)}
          </ul>
        </section>
      )}
    </>
  );
}
