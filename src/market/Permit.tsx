import type { RefObject } from 'react';
import { Link } from 'react-router';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { OutLink } from '../ui/OutLink.tsx';
import { useTask } from '../ui/useTask.ts';
import { INVIMA } from './links.ts';
import { type Check, useWriteCheck } from './useChecks.ts';

/** Before spending: whether it can be sold at all. Only the person can settle it. `answer` takes the focus, because this card goes away. */
export function PermitCard({ check, answer }: { check: Check; answer: RefObject<HTMLElement | null> }) {
  const { t } = useI18n();
  const { save } = useWriteCheck();
  const { busy, error, run } = useTask<MessageKey>();
  const settle = (permit: 'confirmed' | 'not_needed') => () => {
    void run(async () => {
      const failure = await save(check.id, { permit });
      if (failure === null) answer.current?.focus();
      return failure;
    });
  };
  return (
    <section className="card c7">
      <h2>{t('permit.title')}</h2>
      <p>{t('permit.text')}</p>
      <div className="actions"><OutLink to={INVIMA}>{t('permit.search')}</OutLink><Link className="btn" to="?open=message" preventScrollReset>{t('msg.go')}</Link></div>
      <div className="actions">
        <button type="button" className="btn primary" aria-disabled={busy} onClick={settle('confirmed')}>{t('permit.confirmed')}</button>
        <button type="button" className="btn" aria-disabled={busy} onClick={settle('not_needed')}>{t('permit.not_needed')}</button>
      </div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <p className="muted small">{t('permit.legal')}</p>
    </section>
  );
}

/** What the person said about the permit, and the way back. */
export function PermitSaid({ check, answer }: { check: Check; answer: RefObject<HTMLElement | null> }) {
  const { t } = useI18n();
  const { save } = useWriteCheck();
  const { busy, error, run } = useTask<MessageKey>();
  if (check.permit === null || check.answers.permit === 'no') return null;
  return (
    <>
      <div className="row">
        <p>{t(`permit.said.${check.permit}`)}</p>
        <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => {
          void run(async () => {
            const failure = await save(check.id, { permit: null });
            if (failure === null) answer.current?.focus();
            return failure;
          });
        }}>{t('permit.undo')}</button>
      </div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}
