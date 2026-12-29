import { type Dispatch, type ReactNode, type SetStateAction, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';

import { GENERAL, OF_PRODUCT, OF_TEST, QUESTION_KEYS, type QuestionKey } from '../../supabase/functions/_shared/ask/facts.ts';
import { matchQuestion, productNamed } from '../../supabase/functions/_shared/ask/match.ts';
import { MOST_ANSWER, MOST_TURNS } from '../../supabase/functions/_shared/assistant/types.ts';
import { dayOf } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { EntryForm } from '../ledger/EntryForm.tsx';
import { OrderForm } from '../orders/OrderForm.tsx';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { Answer } from './Answer.tsx';
import { AssistantReply, limitOf, sayWhy } from './AssistantReply.tsx';
import { type Done, DraftCard } from './DraftCard.tsx';
import { type Reply, useAskAssistant, useAssistantStatus } from './useAssistant.ts';
import { useDictation } from './useDictation.ts';
import { useFacts } from './useFacts.ts';
import { useReadAloud } from './useReadAloud.ts';
import { Write } from './Write.tsx';

/**
 * Something that was asked: a question the app knows, whose answer is always today's, and `text` if it was written; words it didn't
 * understand, with the questions that look like them; or something for the assistant, that is thinking until there is a `reply`.
 */
export type Said = { id: string } & (
  | { key: QuestionKey; about: string | undefined; text?: string }
  | { text: string; near: readonly QuestionKey[]; about: string | undefined }
  | { text: string; stop: () => void }
  | { text: string; reply: Reply; done?: Done }
);

const MAX = 500;
/** The marks that move while it hears. They are a drawing: no browser says how loud the voice is. */
const MARKS = [30, 55, 80, 45, 95, 70, 35, 60, 90, 50, 25, 65, 85, 40, 55, 30, 75, 45, 20, 35];

/** The ones on offer when no product is open. The others are only found by writing them. */
const FIRST = ['month', 'todo', 'tests', 'budget', 'best', 'how'] as const;

function Questions({ keys, say, onAsk }: { keys: readonly QuestionKey[]; say: (key: QuestionKey) => string; onAsk: (key: QuestionKey) => void }) {
  return <ul className="questions">{keys.map((key) => <li key={key}><button type="button" onClick={() => { onAsk(key); }}>{say(key)}<Icon name="next" /></button></li>)}</ul>;
}

/** A question and its answer. The last one is brought into view, again when the answer arrives, and takes the focus when the button that asked it is gone. */
function Asked({ title, name, isLast, isWaiting = false, wasTapped, children }: { title: string; name: string | undefined; isLast: boolean; isWaiting?: boolean; wasTapped: boolean; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { if (isLast) heading.current?.scrollIntoView({ block: 'start' }); }, [isLast, isWaiting]);
  useEffect(() => { if (isLast && wasTapped) heading.current?.focus({ preventScroll: true }); }, [isLast, wasTapped]);
  return (
    <li>
      <h3 ref={heading} tabIndex={-1} className="long">{title}</h3>
      {name !== undefined && <p className="source">{name}</p>}
      {children}
    </li>
  );
}

/** What the app can answer by itself, with the figures of the person. What is written leaves the device only for the assistant, if there is one. */
export function AskSheet({ talk, onTalk, about: open, isChecking, onClose }: { talk: readonly Said[]; onTalk: Dispatch<SetStateAction<readonly Said[]>>; about: string | undefined; isChecking: boolean; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { answer, nameOf, products, query } = useFacts();
  const { pathname } = useLocation();
  const status = useAssistantStatus().data;
  const askAssistant = useAskAssistant();
  const isOn = status?.is_on === true;
  const limit = limitOf(status);
  const box = useRef<HTMLInputElement>(null);
  /** What the assistant prepared and the person is changing. */
  const [changing, setChanging] = useState<string>();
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
  const isTested = (product: string) => answer('test_now', product)?.key === 'tests';
  const isTestOpen = about !== undefined && !isChecking && isTested(about);
  const worthAsking = (product: string, isTest: boolean) => (isTest ? OF_TEST : OF_PRODUCT).filter((key) => {
    const fact = answer(key, product);
    return fact !== undefined && fact.key !== 'nothing' && !(fact.key === 'change' && fact.works);
  });
  const offered: readonly QuestionKey[] = about === undefined ? FIRST : worthAsking(about, isTestOpen);
  const known: readonly QuestionKey[] = about === undefined ? GENERAL : [...(isTestOpen ? OF_TEST : []), ...OF_PRODUCT, ...GENERAL];

  const sayFor = (product: string | undefined) => (key: QuestionKey) => {
    const fact = key === 'why' ? answer('why', product) : undefined;
    return fact?.key === 'product' ? t('talk.q.why', { verdict: t(`verdict.${fact.verdict}`) }) : t(key === 'why' ? 'talk.q.why.any' : `talk.q.${key}`);
  };
  const say = sayFor(about);
  const isGeneral = (key: QuestionKey) => (GENERAL as readonly QuestionKey[]).includes(key);
  const isSame = (said: Said, key: QuestionKey, product: string | undefined) => 'key' in said && said.key === key && said.about === (isGeneral(key) ? undefined : product);
  /** Asked again, it moves to the end instead of being there twice. */
  const ask = (key: QuestionKey, product: string | undefined, text?: string): string => {
    const id = unread.current = crypto.randomUUID();
    onTalk([...talk.filter((said) => !isSame(said, key, product)), { id, key, about: isGeneral(key) ? undefined : product, ...(text !== undefined && { text }) }]);
    return id;
  };
  const tap = (key: QuestionKey, product = about) => { setTapped(ask(key, product)); };

  const isThinking = talk.some((said) => 'stop' in said);
  /** To the assistant, with the last things that were said. In place of `instead`, if it was asked before. */
  const think = (text: string, instead?: string) => {
    const id = unread.current = crypto.randomUUID();
    const before = talk.filter((said) => said.id !== instead);
    if (limit !== undefined) {
      onTalk([...before, { id, text, reply: { kind: 'unavailable', why: limit } }]);
      return id;
    }
    const turns = before.flatMap((said) => {
      if ('key' in said) return [{ asked: sayFor(said.about)(said.key), answered: '' }];
      return 'reply' in said && said.reply.kind === 'answer' ? [{ asked: said.text, answered: said.reply.text.slice(0, MOST_ANSWER) }] : [];
    }).slice(-MOST_TURNS);
    const waiting = new AbortController();
    onTalk([...before, { id, text, stop: () => { waiting.abort(); } }]);
    // The page, without what it is about: that goes apart.
    const place = pathname.split('/').filter((part) => /^[a-z]*$/.test(part)).join('/');
    void askAssistant({ text, turns, place, product: about ?? null, locale, today: dayOf(new Date()) }, waiting.signal)
      // The panel may be closed by then. If it was stopped, it isn't in the talk any more.
      .then((reply) => { onTalk((now) => now.map((said) => (said.id === id ? { id, text, reply } : said))); });
    return id;
  };
  const stop = (id: string, text: string, stopIt: () => void) => {
    stopIt();
    onTalk((now) => now.filter((said) => said.id !== id));
    setText(text);
    box.current?.focus();
  };
  const finish = (id: string, done: Done) => { onTalk((now) => now.map((said) => (said.id === id && 'reply' in said ? { ...said, done } : said))); };

  const send = () => {
    const asked = text.trim();
    if (asked === '') return;
    const named = productNamed(asked, products, locale);
    const product = named ?? about;
    const found = matchQuestion(asked, named === undefined ? known : QUESTION_KEYS, locale);
    // With an amount it is something to work out or to write down, and never one of the questions of the app. And what is asked of one product isn't answered with the figure of them all.
    if ('sure' in found && !(isOn && /\d/.test(asked)) && (named === undefined || !isGeneral(found.sure))) ask(found.sure, product, asked);
    else if (!isOn) {
      const near = 'near' in found ? found.near : [found.sure];
      onTalk([...talk, { id: unread.current = crypto.randomUUID(), text: asked, about: product, near: near.length > 0 || named === undefined ? near : worthAsking(named, isTested(named)) }]);
    }
    else if (isThinking) return;
    else think(asked);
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
  const isAnswered = last !== undefined && ('near' in last || 'reply' in last || ('key' in last && answer(last.key, last.about) !== undefined));
  useEffect(() => {
    if (!isAnswered || unread.current !== last.id) return;
    unread.current = undefined;
    // The first line is the question. The words of the assistant are enough: the figures are in them.
    voice.say(() => ('reply' in last && last.reply.kind === 'answer' && last.reply.text !== '' ? last.reply.text
      : (list.current?.lastElementChild as HTMLElement).innerText.split('\n').slice(1).join('\n')));
  });
  const rest = offered.filter((key) => !talk.some((said) => isSame(said, key, about)));
  /** The last one already ends with questions to choose from. */
  const hasOwn = last !== undefined && ('near' in last || ('reply' in last && last.reply.kind !== 'answer'));
  const [no, until] = limit === undefined ? [] : sayWhy(limit, status, i18n);

  const changed = talk.find((said) => said.id === changing);
  if (changed !== undefined && 'reply' in changed && changed.reply.kind === 'answer' && changed.reply.draft !== null && changed.reply.draft.do !== 'open') {
    const { id, reply: { draft } } = changed;
    // One this device doesn't know is chosen again: the list can't show it, and saving it would be blind.
    const product = draft.product !== null && nameOf(draft.product) !== undefined ? draft.product : null;
    const leave = () => { setTapped(id); setChanging(undefined); };
    const saved = (day: string | null) => { finish(id, { day }); leave(); };
    // The same panel, with other contents: closing one to open another would give the focus back to the page.
    return (
      <Sheet title={t('form.title')} onClose={onClose}>
        {draft.do === 'sale' ? <OrderForm start={{ id, ...draft, product: product ?? '' }} onSaved={() => { saved(null); }} />
          : <EntryForm id={id} start={{ type: draft.type, amount_minor: draft.amount, day: draft.day, product_id: product }} onSaved={saved} />}
        <div className="actions"><button type="button" className="btn quiet" onClick={leave}><Icon name="back" />{t('draft.back')}</button></div>
      </Sheet>
    );
  }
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
        {talk.length === 0 && (!isOn ? <p>{t('talk.intro')}</p> : no !== undefined ? <div className="aside said"><p><strong>{no}</strong></p><p>{until}</p></div> : (
          <>
            <p>{t('talk.intro.on')}</p>
            <p className="source">{t('talk.intro.who')} <Link to="/privacy">{t('talk.intro.more')}</Link></p>
          </>
        ))}
        <div role="log">
          {talk.length > 0 && <ul ref={list} className="talk">
            {talk.map((said) => {
              const common = { isLast: said === last && !isHearing, wasTapped: said.id === tapped };
              if ('stop' in said) {
                return (
                  <Asked key={said.id} {...common} isWaiting title={said.text} name={undefined}>
                    <p className="muted">{t('talk.thinking')}</p>
                    <div className="actions"><button type="button" className="btn" onClick={() => { stop(said.id, said.text, said.stop); }}>{t('talk.stop')}</button></div>
                  </Asked>
                );
              }
              if ('reply' in said) {
                const { id, text: asked, reply, done } = said;
                return (
                  <Asked key={id} {...common} title={asked} name={undefined}>
                    <AssistantReply reply={reply} status={status} open={open} nameOf={nameOf} canDoubt={(product) => answer('why', product)?.key === 'product'} onRead={voice.read}
                      onRetry={() => { if (!isThinking) setTapped(think(asked, id)); }}>
                      <Questions keys={reply.kind === 'refused' ? offered.slice(0, 2) : offered} say={say} onAsk={tap} />
                    </AssistantReply>
                    {reply.kind === 'answer' && reply.draft !== null && reply.draft.do !== 'open' && <DraftCard id={id} draft={reply.draft} done={done} nameOf={nameOf} onDone={(what) => { finish(id, what); }} onChange={() => { setChanging(id); }} />}
                  </Asked>
                );
              }
              if ('near' in said) {
                // With none like it, the ones of where the person is now.
                const [keys, product] = said.near.length > 0 ? [said.near, said.about] : [offered, about];
                return (
                  <Asked key={said.id} {...common} title={said.text} name={undefined}>
                    <p>{t(said.near.length > 0 ? 'talk.unknown' : 'talk.unknown.these')}</p>
                    <Questions keys={keys} say={sayFor(product)} onAsk={(key) => { tap(key, product); }} />
                  </Asked>
                );
              }
              const fact = answer(said.key, said.about);
              return (
                <Asked key={said.id} {...common} title={sayFor(said.about)(said.key)} name={said.about === open || said.about === undefined ? undefined : nameOf(said.about)}>
                  {fact === undefined ? <p>{t(query.isFetching ? 'talk.reading' : 'talk.unread')}</p> : <Answer fact={fact} about={said.about} />}
                  {isOn && !isThinking && said.text !== undefined && <div className="actions"><button type="button" className="btn quiet" onClick={() => { setTapped(think(said.text ?? '', said.id)); }}>{t('talk.not.that')}</button></div>}
                </Asked>
              );
            })}
          </ul>}
        </div>
        {about !== undefined && why === undefined && <p className="muted">{t(query.isFetching ? 'talk.reading' : 'talk.unread')}</p>}
        {rest.length > 0 && !hasOwn && <Questions keys={rest} say={say} onAsk={tap} />}
      </div>
      <Write
        box={box} value={text} max={MAX} ear={ear.state} isReading={voice.isReading}
        onChange={setText} onSend={send} onSpeak={speak} onStop={ear.stop} onQuiet={voice.stop}
      />
    </Sheet>
  );
}
