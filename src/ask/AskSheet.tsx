import { type ReactNode, useEffect, useRef, useState } from 'react';

import { GENERAL, OF_PRODUCT, OF_TEST, type QuestionKey } from '../../supabase/functions/_shared/ask/facts.ts';
import { matchQuestion } from '../../supabase/functions/_shared/ask/match.ts';
import { useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Answer } from './Answer.tsx';
import { useDictation } from './useDictation.ts';
import { useFacts } from './useFacts.ts';
import { useReadAloud } from './useReadAloud.ts';
import { Write } from './Write.tsx';

/** Something that was asked: a question the app knows, or words it didn't understand and the questions that look like them. The answers are always today's. */
export type Said = { id: string } & ({ key: QuestionKey; about: string | undefined } | { text: string; near: readonly QuestionKey[] });

const MAX = 500;
/** The marks that move while it hears. They are a drawing: no browser says how loud the voice is. */
const MARKS = [30, 55, 80, 45, 95, 70, 35, 60, 90, 50, 25, 65, 85, 40, 55, 30, 75, 45, 20, 35];

/** The ones on offer when no product is open. The others are only found by writing them. */
const FIRST = ['month', 'todo', 'tests', 'budget', 'best', 'how'] as const;

function Questions({ keys, say, onAsk }: { keys: readonly QuestionKey[]; say: (key: QuestionKey) => string; onAsk: (key: QuestionKey) => void }) {
  return <ul className="questions">{keys.map((key) => <li key={key}><button type="button" onClick={() => { onAsk(key); }}>{say(key)}<Icon name="next" /></button></li>)}</ul>;
}

/** A question and its answer. The last one is brought into view, and takes the focus when the button that asked it is gone. */
function Asked({ title, name, isLast, wasTapped, children }: { title: string; name: string | undefined; isLast: boolean; wasTapped: boolean; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!isLast) return;
    heading.current?.scrollIntoView({ block: 'start' });
    if (wasTapped) heading.current?.focus({ preventScroll: true });
  }, [isLast, wasTapped]);
  return (
    <li>
      <h3 ref={heading} tabIndex={-1} className="long">{title}</h3>
      {name !== undefined && <p className="source">{name}</p>}
      {children}
    </li>
  );
}

/** What the app can answer by itself, with the figures of the person. Nothing that is written here leaves the device. */
export function AskSheet({ talk, onTalk, about: open, isChecking, onClose }: { talk: readonly Said[]; onTalk: (talk: readonly Said[]) => void; about: string | undefined; isChecking: boolean; onClose: () => void }) {
  const { locale, t } = useI18n();
  const { answer, nameOf, query } = useFacts();
  const [text, setText] = useState('');
  const [tapped, setTapped] = useState<string>();
  const [heard, setHeard] = useState('');
  /** What was in the box before speaking. */
  const written = useRef('');
  const ear = useDictation(locale, (now) => {
    setHeard(now);
    setText(`${written.current} ${now}`.trim().slice(0, MAX));
  });
  const isHearing = ear.state === 'listening';
  const voice = useReadAloud();
  const list = useRef<HTMLUListElement>(null);
  /** What was just asked, until it is read aloud. */
  const unread = useRef<string>(undefined);

  const why = answer('why', open);
  // A product that isn't in the radar has nothing to ask about.
  const about = why?.key === 'nothing' ? undefined : open;
  const isTested = about !== undefined && !isChecking && answer('test_now', about)?.key === 'tests';
  const worthAsking = (key: QuestionKey) => {
    const fact = answer(key, about);
    return fact !== undefined && fact.key !== 'nothing' && !(fact.key === 'change' && fact.works);
  };
  const offered: readonly QuestionKey[] = about === undefined ? FIRST : (isTested ? OF_TEST : OF_PRODUCT).filter(worthAsking);
  const known: readonly QuestionKey[] = about === undefined ? GENERAL : [...(isTested ? OF_TEST : []), ...OF_PRODUCT, ...GENERAL];

  const sayFor = (product: string | undefined) => (key: QuestionKey) => {
    const fact = key === 'why' ? answer('why', product) : undefined;
    return fact?.key === 'product' ? t('talk.q.why', { verdict: t(`verdict.${fact.verdict}`) }) : t(key === 'why' ? 'talk.q.why.any' : `talk.q.${key}`);
  };
  const say = sayFor(about);
  const productOf = (key: QuestionKey) => ((GENERAL as readonly QuestionKey[]).includes(key) ? undefined : about);
  const isSame = (said: Said, key: QuestionKey) => 'key' in said && said.key === key && said.about === productOf(key);
  /** Asked again, it moves to the end instead of being there twice. */
  const ask = (key: QuestionKey): string => {
    const id = unread.current = crypto.randomUUID();
    onTalk([...talk.filter((said) => !isSame(said, key)), { id, key, about: productOf(key) }]);
    return id;
  };
  const tap = (key: QuestionKey) => { setTapped(ask(key)); };
  const send = () => {
    const asked = text.trim();
    if (asked === '') return;
    const found = matchQuestion(asked, known, locale);
    if ('sure' in found) ask(found.sure);
    else onTalk([...talk, { id: unread.current = crypto.randomUUID(), text: asked, near: found.near }]);
    ear.cancel();
    setTapped(undefined);
    setText('');
  };

  const speak = () => {
    voice.stop();
    // The button of the last question must not get the focus back when the talk returns.
    setTapped(undefined);
    setHeard('');
    written.current = text.trim();
    ear.start();
  };

  const last = talk.at(-1);
  const isAnswered = last !== undefined && ('near' in last || answer(last.key, last.about) !== undefined);
  useEffect(() => {
    if (!isAnswered || unread.current !== last.id) return;
    unread.current = undefined;
    // The first line is the question.
    voice.say(() => (list.current?.lastElementChild as HTMLElement).innerText.split('\n').slice(1).join('\n'));
  });
  const rest = offered.filter((key) => !talk.some((said) => isSame(said, key)));
  return (
    <Sheet title={t('talk.title')} onClose={onClose}>
      {isHearing && (
        <div className="said">
          <h3>{t('talk.listening')}</h3>
          <div className={`voice ${heard === '' ? '' : 'on'}`} aria-hidden="true">{MARKS.map((height, index) => <i key={index} style={{ height: `${String(height)}%` }} />)}</div>
          <p className="hearing">{heard}</p>
        </div>
      )}
      <div className="asked" hidden={isHearing}>
        <DataNotice query={query} />
        {talk.length === 0 && <p>{t('talk.intro')}</p>}
        <div role="log">
          {talk.length > 0 && <ul ref={list} className="talk">
            {talk.map((said) => {
              const common = { isLast: said === last && !isHearing, wasTapped: said.id === tapped };
              if (!('key' in said)) {
                return (
                  <Asked key={said.id} {...common} title={said.text} name={undefined}>
                    <p>{t(said.near.length > 0 ? 'talk.unknown' : 'talk.unknown.these')}</p>
                    <Questions keys={said.near.length > 0 ? said.near : offered} say={say} onAsk={tap} />
                  </Asked>
                );
              }
              const fact = answer(said.key, said.about);
              return (
                <Asked key={said.id} {...common} title={sayFor(said.about)(said.key)} name={said.about === open || said.about === undefined ? undefined : nameOf(said.about)}>
                  {fact === undefined ? <p>{t(query.isFetching ? 'talk.reading' : 'talk.unread')}</p> : <Answer fact={fact} about={said.about} />}
                </Asked>
              );
            })}
          </ul>}
        </div>
        {about !== undefined && why === undefined && <p className="muted">{t(query.isFetching ? 'talk.reading' : 'talk.unread')}</p>}
        {rest.length > 0 && !(last !== undefined && 'near' in last) && <Questions keys={rest} say={say} onAsk={tap} />}
      </div>
      <Write
        value={text} max={MAX} ear={ear.state} isReading={voice.isReading}
        onChange={setText} onSend={send} onSpeak={speak} onStop={ear.stop} onQuiet={voice.stop}
      />
    </Sheet>
  );
}
