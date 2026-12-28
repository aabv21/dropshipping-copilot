import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { againstOf, fits, inForce, type Lesson, type Result } from '../../supabase/functions/_shared/lessons.ts';
import { NICHES } from '../../supabase/functions/_shared/niches.ts';
import { dayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useProfile } from '../profile/useProfile.ts';
import { useTested } from '../trials/useTested.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { Losing } from '../ui/Losing.tsx';
import { useTask } from '../ui/useTask.ts';
import { sayEffect } from './drafts.ts';
import { WordsForm } from './LessonOffer.tsx';
import { useLearned, useLessons, useWriteLesson } from './useLessons.ts';

interface Known { results: readonly Result[]; nameOf: (product: string) => string }

/** Where a lesson comes from, or why it isn't a rule any more. */
function Source({ lesson, results, nameOf }: { lesson: Lesson } & Known) {
  const { locale, t } = useI18n();
  const { source, points, reason, state, created_on } = lesson;
  if (state === 'refused') return t('learned.refused');
  const against = againstOf(lesson, results);
  if (against !== undefined) return t(against.outcome === 'won' ? 'learned.was.won' : 'learned.was.lost', { product: nameOf(against.product) });
  const outcome = reason === null && points >= 0 ? 'won' : 'lost';
  const from = source === 'results' ? results.filter((result) => result.outcome === outcome && (outcome === 'won' || result.reason === reason) && fits(lesson, result)) : [];
  if (from.length === 0) return t(source === 'results' ? 'learned.from' : 'learned.said', { day: dayName(created_on, locale) });
  const names = new Intl.ListFormat(REGION[locale]).formatToParts(from.map(({ product }) => nameOf(product)));
  let index = 0;
  return (
    <>
      {t(outcome === 'won' ? 'learned.from.won' : 'learned.from.lost')}{' '}
      {names.map(({ type, value }, at) => {
        const result = type === 'element' ? from[index++] : undefined;
        return result === undefined ? value : <Link key={at} to={`/radar/${result.product}?test=${result.test}`}>{value}</Link>;
      })}.
    </>
  );
}

function Row({ lesson, moved, onMoved, ...known }: { lesson: Lesson; moved: boolean; onMoved: (id: string | null) => void } & Known) {
  const i18n = useI18n();
  const { t } = i18n;
  const { change, forget } = useWriteLesson();
  const { busy, error, run } = useTask<MessageKey>();
  const [isWriting, setIsWriting] = useState(false);
  const { id, text, other_way, state } = lesson;
  const which = (label: MessageKey) => t('guide.which', { do: t(label), step: text });
  const put = (task: () => Promise<MessageKey | null>, focus: string | null) => {
    void run(async () => {
      const failure = await task();
      if (failure === null) onMoved(focus);
      return failure;
    });
  };
  if (isWriting) return <li><WordsForm text={text} otherWay={other_way} save={(words) => change(id, words)} onDone={() => { setIsWriting(false); onMoved(id); }} /></li>;
  const next = state === 'active' ? { state: 'paused', label: 'learned.pause' } as const : { state: 'active', label: 'learned.use' } as const;
  return (
    <li>
      <h3 ref={moved ? focusHere : undefined} tabIndex={-1}>{text}</h3>
      {other_way !== '' && <p>{other_way}</p>}
      <p>{sayEffect(inForce({ ...lesson, state: 'active' }, known.results) === 'rule' ? lesson : { ...lesson, points: 0 }, i18n)}</p>
      <p className="muted small"><Source lesson={lesson} {...known} /></p>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="button" className="btn" aria-label={which('learned.change')} onClick={() => { setIsWriting(true); }}>{t('learned.change')}</button>
        <button type="button" className="btn" aria-label={which(next.label)} aria-disabled={busy} onClick={() => { put(() => change(id, { state: next.state }), id); }}>{t(next.label)}</button>
        <Losing what={t('time.delete')} label={which('time.delete')} yes={t('time.delete.yes')} busy={busy} onYes={() => { put(() => forget(id), null); }} />
      </div>
    </li>
  );
}

/** All the app learned from the person, where each thing comes from, and the way to change it. */
export function LearnedScreen() {
  const { locale, t } = useI18n();
  const query = useLessons();
  const learned = useLearned();
  const { tested } = useTested();
  const { data: profile } = useProfile();
  /** The lesson that was just changed, or null when one was forgotten. */
  const [moved, setMoved] = useState<string | null>();
  const lessons = query.data;
  const results = learned?.results ?? [];
  const nameOf = (product: string) => tested?.find(({ test }) => test.product_id === product)?.name ?? '';
  const never = NICHES.filter((niche) => profile?.niches_never.includes(niche)).map((niche, index) => (index === 0 ? t(`niche.${niche}`) : t(`niche.${niche}`).toLocaleLowerCase()));

  const group = (title: MessageKey, does: ReturnType<typeof inForce>): ReactNode => {
    const rows = lessons?.filter((lesson) => inForce(lesson, results) === does) ?? [];
    return rows.length > 0 && (
      <section className="card">
        <h2>{t(title)}</h2>
        <ul className="list learned">{rows.map((lesson) => <Row key={lesson.id} lesson={lesson} results={results} nameOf={nameOf} moved={moved === lesson.id} onMoved={setMoved} />)}</ul>
      </section>
    );
  };
  return (
    <>
      <nav aria-label={t('nav.more')}><Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link></nav>
      <h1 key={lessons?.length} ref={moved === null ? focusHere : undefined} tabIndex={-1}>{t('learned.title')}</h1>
      <DataNotice query={query} />
      {learned !== undefined && lessons !== undefined && (
        <>
          {lessons.length === 0 && <section className="card"><p>{t('learned.none')}</p></section>}
          {group('learned.rules', 'rule')}
          {group('learned.reminders', 'reminder')}
          {group('learned.off', 'off')}
        </>
      )}
      {profile !== undefined && (
        <section className="card">
          <h2>{t('learned.never')}</h2>
          <p>{never.length === 0 ? t('learned.never.none') : t('learned.never.what', { niches: new Intl.ListFormat(REGION[locale]).format(never) })}</p>
          <div className="actions"><Link className="btn" to="/more?open=profile">{t('learned.never.go')}</Link></div>
        </section>
      )}
    </>
  );
}
