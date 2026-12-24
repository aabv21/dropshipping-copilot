import { useState } from 'react';
import { useSearchParams } from 'react-router';

import { dayOf } from '../i18n/dates.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Finished, Waiting } from './Result.tsx';
import { Running } from './Running.tsx';
import { useTested } from './useTested.ts';

/** One test, wherever it is: running, waiting for its orders, or with its result. */
export function TestScreen({ id }: { id: string }) {
  const [params] = useSearchParams();
  const { tested: all, query } = useTested();
  /** The person has just changed where it is, so the focus goes to what took its place. */
  const [moved, setMoved] = useState(false);
  const tested = all?.find(({ test }) => test.id === id);
  const onMoved = () => { setMoved(true); };
  if (tested === undefined) return <DataNotice query={query} />;
  const { test, phase, outcome } = tested;
  const isLast = all?.find((other) => other.test.product_id === test.product_id)?.test.id === id;
  return (
    <>
      <DataNotice query={query} />
      {phase === 'running' && <Running tested={tested} panel={params.get('open')} moved={moved} onMoved={onMoved} />}
      {phase === 'waiting' && <Waiting tested={tested} canUndo={isLast} moved={moved} onMoved={onMoved} />}
      {phase === 'finished' && outcome !== 'pending' && <Finished key={outcome} tested={tested} all={all ?? []} outcome={outcome} canUndo={isLast} canRepeat={isLast && test.started_on < dayOf(new Date())} moved={moved} onMoved={onMoved} />}
    </>
  );
}
