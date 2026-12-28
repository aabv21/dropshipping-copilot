import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { leastAngle } from '../../supabase/functions/_shared/campaign/learned.ts';
import { fits, type Lesson, proposals, type Result } from '../../supabase/functions/_shared/lessons.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import type { Tested } from '../trials/useTested.ts';
import { Area } from '../ui/Area.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { useTask } from '../ui/useTask.ts';
import { type Draft, draftOfReason, draftOfWins, MOST_TEXT, sayAbout, sayEffect } from './drafts.ts';
import { useLearned, useLessons, useWriteLesson } from './useLessons.ts';

/** What a lesson says, to put it in other words. `save` may only keep them on screen. */
export function WordsForm({ text, otherWay, save, onDone }: { text: string; otherWay: string; save: (words: { text: string; other_way: string }) => Promise<MessageKey | null>; onDone: () => void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState(text);
  const [way, setWay] = useState(otherWay);
  return (
    <CheckForm problem={() => (typed.trim() === '' ? { text: t('lesson.text.missing') } : null)} save={() => save({ text: typed.trim(), other_way: way.trim() })} onDone={onDone}
      buttons={(busy) => (
        <>
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          <button type="button" className="btn quiet" onClick={onDone}>{t('guide.leave')}</button>
        </>
      )}>
      {() => (
        <>
          <Area label={t('lesson.text')} rows={2} maxLength={MOST_TEXT} autoFocus value={typed} onChange={({ target }) => { setTyped(target.value); }} />
          <Area label={t('lesson.way')} rows={2} maxLength={MOST_TEXT} value={way} onChange={({ target }) => { setWay(target.value); }} />
        </>
      )}
    </CheckForm>
  );
}

type Answer = Lesson['kind'] | 'refused';

/** Keeps what the person answered. `replaced` is a lesson about the same that this one takes the place of. */
function useAnswer() {
  const { learn, change } = useWriteLesson();
  const { busy, error, run } = useTask<MessageKey>();
  // One per offer, so saving again after a lost answer can't learn it twice.
  const [id] = useState(() => crypto.randomUUID());
  const [answer, setAnswer] = useState<Answer | null>(null);
  const reply = (draft: Draft, chosen: Answer, replaced?: string) => {
    void run(async () => {
      const kind = chosen === 'refused' && draft.points !== 0 ? 'rule' : chosen === 'refused' ? 'reminder' : chosen;
      const { niche, ...said } = { ...draft, kind, points: kind === 'rule' ? draft.points : 0, state: chosen === 'refused' ? 'refused' : 'active' };
      const failure = await (replaced === undefined ? learn({ id, niche, ...said }) : change(replaced, said));
      if (failure === null) setAnswer(chosen);
      return failure;
    });
  };
  return { answer, setAnswer, busy, error, reply };
}

function Learned() {
  const { t } = useI18n();
  return (
    <>
      <p ref={focusHere} tabIndex={-1}>{t('lesson.learned')}</p>
      <div className="actions"><Link className="btn" to="/more/learned">{t('lesson.see')}</Link></div>
    </>
  );
}

/** What could be learned from something the person just said. Nothing is until they agree, and what the app already knows isn't asked. */
export function LessonOffer({ draft: first, note = '' }: { draft: Draft; note?: string }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { data: lessons } = useLessons();
  const { answer, setAnswer, busy, error, reply } = useAnswer();
  const same = lessons?.find(({ niche, reason, text }) => niche === first.niche && (first.reason === null ? text === first.text : reason === first.reason));
  const [picked, setPicked] = useState<Lesson['kind']>();
  const [words, setWords] = useState<Pick<Draft, 'text' | 'other_way'>>();
  const [isWriting, setIsWriting] = useState(false);
  const [moved, setMoved] = useState(false);

  if (answer === 'refused') return <p ref={focusHere} tabIndex={-1}>{t('lesson.left')}</p>;
  if (answer !== null) return <Learned />;
  if (lessons === undefined || (same !== undefined && (same.state === 'refused' || fits(same, { niche: first.niche, price: first.price_from })))) return null;
  const draft = { ...first, ...words };
  const kind = draft.points === 0 ? 'reminder' : picked ?? same?.kind ?? 'reminder';
  const choices = [['reminder', 'lesson.reminder', 0], ['rule', 'lesson.rule', draft.points]] as const;
  return (
    <div className="said">
      <p>{t('lesson.ask')}</p>
      <div className="draft">
        {isWriting ? (
          <WordsForm text={draft.text} otherWay={draft.other_way} onDone={() => { setIsWriting(false); setMoved(true); }} save={(said) => { setWords(said); return Promise.resolve(null); }} />
        ) : (
          <>
            <h3 ref={moved ? focusHere : undefined} tabIndex={-1}>{draft.text}</h3>
            {note !== '' && note !== draft.text && <p>«{note}»</p>}
            {draft.other_way !== '' && <div><p><strong>{t('lesson.way')}</strong></p><p>{draft.other_way}</p></div>}
          </>
        )}
      </div>
      {!isWriting && draft.points !== 0 && (
        <fieldset>
          <legend>{t('lesson.next')}</legend>
          <div className="choices">
            {choices.map(([value, label, points]) => (
              <label key={value} className="choice">
                <input type="radio" name="lesson-kind" checked={kind === value} onChange={() => { setPicked(value); }} />
                <span><strong>{t(label)}</strong> <span className="muted">{sayEffect({ ...draft, points }, i18n)}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
      )}
      {!isWriting && draft.points === 0 && <p className="muted small">{sayEffect(draft, i18n)}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      {!isWriting && (
        <div className="actions">
          <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { reply(draft, kind, same?.id); }}>{t('lesson.learn')}</button>
          <button type="button" className="btn" onClick={() => { setIsWriting(true); }}>{t('lesson.words')}</button>
          <button type="button" className="btn quiet" onClick={() => { setAnswer('refused'); }}>{t('lesson.refuse')}</button>
        </div>
      )}
    </div>
  );
}

/** Which of the results repeat, if this test is one of them. */
export function useRepeated(test: string) {
  const known = useLearned();
  return known && proposals(known.results, known.lessons).find(({ tests }) => tests.includes(test));
}

/** Something that keeps happening: the tests that show it, and the rule it would make. */
export function Repeated({ tested, all }: { tested: Tested; all: readonly Tested[] }): ReactNode {
  const i18n = useI18n();
  const { t } = i18n;
  const { data: lessons } = useLessons();
  const { answer, busy, error, reply } = useAnswer();
  const found = useRepeated(tested.test.id);
  if (answer !== null) return <section className="card">{answer === 'refused' ? <p ref={focusHere} tabIndex={-1}>{t('lesson.refused')}</p> : <Learned />}</section>;
  if (found === undefined) return null;
  const { niche, outcome, reason, priceFrom, tests } = found;
  const draft = outcome === 'won' ? draftOfWins(niche, i18n) : draftOfReason(reason, niche, priceFrom, 'results', i18n);
  if (draft === null) return null;
  // The same, said by the person after one of them: this takes its place, unless they refuse it.
  const replaced = lessons?.find((lesson) => reason !== null && lesson.niche === niche && lesson.reason === reason)?.id;
  const rows = all.filter(({ test }) => tests.includes(test.id));
  const answers = [['rule', 'lesson.learn', 'primary'], ['reminder', 'lesson.only', ''], ['refused', 'lesson.refuse', 'quiet']] as const;
  return (
    <section className="card">
      <h2>{t('lesson.times', { n: rows.length })}</h2>
      <p className="lead">{draft.text}</p>
      <table className="parts">
        <thead><tr><th scope="col">{t('lesson.table.product')}</th><th scope="col">{t('lesson.table.price')}</th><th scope="col">{t(outcome === 'won' ? 'lesson.table.won' : 'lesson.table.lost')}</th></tr></thead>
        <tbody>
          {rows.map(({ test, name, figures: { kept } }) => (
            <tr key={test.id}><th scope="row">{name}</th><td className="num">{test.price === null ? t('profile.unset') : pesos(test.price, i18n)}</td><td className="num">{pesos(Math.abs(kept), i18n)}</td></tr>
          ))}
        </tbody>
      </table>
      <div className="aside said"><p><strong>{t('lesson.way')}</strong></p><p>{draft.other_way}</p></div>
      <p>{t(draft.points < 0 ? 'lesson.if.down' : 'lesson.if.up', { about: sayAbout(draft, i18n), n: Math.abs(draft.points) })}</p>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {answers.map(([value, label, look]) => <button key={value} type="button" className={`btn ${look}`} aria-disabled={busy} onClick={() => { reply(draft, value, value === 'refused' ? undefined : replaced); }}>{t(label)}</button>)}
      </div>
    </section>
  );
}

/** After saying why a test was lost: the same question, of one alone. When it is one of several alike, they say more. */
export function LessonOfTest({ result, ads, untold }: { result: Result; ads: Tested['ads']; untold: number }) {
  const i18n = useI18n();
  const isRepeated = useRepeated(result.test) !== undefined;
  const draft = draftOfReason(result.reason, result.niche, result.price, 'correction', i18n, leastAngle(ads ?? [], untold));
  return isRepeated || draft === null ? null : <LessonOffer key={result.reason} draft={draft} />;
}
