import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { dayName, dayOf, monthSaid, moveDay, moveMonth } from '../i18n/dates.ts';
import { type I18n, useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { Answer } from './Answer.tsx';
import type { AssistantStatus, Reply } from './useAssistant.ts';
import { canReadAloud } from './useReadAloud.ts';

type Status = AssistantStatus | undefined;
export type Why = Extract<Reply, { kind: 'unavailable' }>['why'];

/** Why a message can't be sent now, before trying. What was read some time ago may be of a day that passed. */
export function limitOf(status: Status): 'month' | 'today' | 'cap' | undefined {
  const today = dayOf(new Date());
  if (status === undefined || status.again_on === null || status.again_on <= today) return undefined;
  // With times left and until next month, what they used up is their part of the money.
  return status.used >= status.most ? 'month' : status.again_on === moveDay(today, 1) ? 'today' : 'cap';
}

/** Why there is no answer, and when there can be one. */
export function sayWhy(why: Why, status: Status, { locale, t }: I18n): [string, string] {
  const month = dayOf(new Date()).slice(0, 7);
  const day = dayName(why === 'today' && status?.again_on ? status.again_on : `${moveMonth(month, 1)}-01`, locale);
  const n = status?.most ?? 100;
  switch (why) {
    case 'month': return [t('talk.no.month', { n, month: monthSaid(month, locale) }), t('talk.no.month.until', { n, day })];
    case 'today': return [t('talk.no.today'), status?.again_on ? t('talk.no.until', { day }) : t('talk.no.free')];
    case 'cap': return [t('talk.no.cap'), t('talk.no.until', { day })];
    case 'off': case 'failed': case 'offline': case 'lost': return [t(`talk.no.${why}`), t('talk.no.free')];
  }
}

/**
 * What the assistant said. The words are its own and were checked; the figures are of the app, with their own way to be told. `children` are
 * questions that the app answers by itself, for when there is no answer.
 */
export function AssistantReply({ reply, status, open, nameOf, canDoubt, onRetry, onRead, children }: {
  reply: Reply; status: Status; open: string | undefined; nameOf: (product: string) => string | undefined; canDoubt: (product: string) => boolean;
  onRetry: () => void; onRead: (text: string) => void; children: ReactNode;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  if (reply.kind === 'refused') return <><p>{t('talk.other')}</p>{children}</>;
  if (reply.kind === 'unavailable') {
    const [what, next] = sayWhy(reply.why, status, i18n);
    const canRetry = reply.why === 'failed' || reply.why === 'lost' || reply.why === 'offline';
    return (
      <>
        <div className="aside said"><p><strong>{what}</strong></p>{canRetry && <div className="actions"><button type="button" className="btn" onClick={onRetry}>{t('talk.retry')}</button></div>}<p>{next}</p></div>
        {children}
      </>
    );
  }
  const { text, facts, draft } = reply;
  const doubted = facts.map(({ about }) => about).find((about) => about !== null && canDoubt(about));
  return (
    <>
      {text !== '' ? text.split('\n').filter((line) => line.trim() !== '').map((line, index) => <p key={index}>{line}</p>) : facts.length > 0 && <p>{t('talk.wordless')}</p>}
      {facts.map(({ fact, about }) => (
        <div className="fact" key={JSON.stringify([fact, about])}>
          {about !== null && about !== open && <p className="source">{nameOf(about)}</p>}
          <Answer fact={fact} about={about ?? undefined} />
        </div>
      ))}
      {draft?.do === 'open' && (
        <div className="actions">
          <Link className="btn primary" to={draft.page === 'budget' ? '/more?open=budget' : `/radar/${draft.product ?? ''}/check?open=start`}>{t(draft.page === 'budget' ? 'draft.budget' : 'draft.test')}</Link>
        </div>
      )}
      {text !== '' && <p className="source">{t(facts.length > 0 ? 'talk.by' : 'talk.by.words')}</p>}
      {(doubted !== undefined || (text !== '' && canReadAloud())) && (
        <div className="actions">
          {text !== '' && canReadAloud() && <button type="button" className="btn quiet" onClick={() => { onRead(text); }}><Icon name="sound" />{t('talk.read')}</button>}
          {doubted !== undefined && <Link className="btn quiet" to={`/radar/${String(doubted)}/check?open=wrong`}>{t('wrong.go')}</Link>}
        </div>
      )}
    </>
  );
}
