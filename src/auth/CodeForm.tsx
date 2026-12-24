import { type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { supabase } from '../lib/supabase.ts';
import { Field } from '../ui/Field.tsx';
import { type CodeSent, forgetCodeSent } from './codeSent.ts';
import { type AuthErrorKey, verifyCode } from './emailAuth.ts';

/** The server refuses a second email to the same address sooner than this. */
const WAIT_S = 60;

const clock = (seconds: number) => `${String(Math.floor(seconds / 60))}:${String(seconds % 60).padStart(2, '0')}`;

export function CodeForm({ sent, onResend, onOtherEmail }: { sent: CodeSent; onResend: () => Promise<AuthErrorKey | null>; onOtherEmail: () => void }) {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<AuthErrorKey | null>(null);
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now);
  // From the clock, not by counting ticks: a phone pauses timers while the person is in their mail app.
  const left = Math.max(0, WAIT_S - Math.floor((now - sent.at) / 1_000));

  useEffect(() => {
    if (left === 0) return undefined;
    const timer = setInterval(() => { setNow(Date.now()); }, 1_000);
    return () => { clearInterval(timer); };
  }, [left]);

  const enter = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const failure = await verifyCode(supabase, sent.email, code);
    setBusy(false);
    setError(failure);
    if (failure === null) forgetCodeSent();
    else input.current?.focus();
  };
  const resend = async () => {
    setBusy(true);
    const failure = await onResend();
    setBusy(false);
    setError(failure);
    if (failure === null) {
      setCode('');
      setNow(Date.now());
    }
    input.current?.focus();
  };

  return (
    <form className="form" noValidate onSubmit={(event) => { void enter(event); }}>
      <h1>{t('code.title')}</h1>
      <p className="long">{t('code.sent')} <strong>{sent.email}</strong>. {t('code.spam')}</p>
      <Field ref={input} label={t('code.label')} error={error === null ? null : t(error)} className="big code" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus
        value={code} onChange={(event) => { setCode(event.target.value); setError(null); }} />
      <button type="submit" className="btn primary full" disabled={busy}>{t('code.enter')}</button>
      <div className="row">
        {left > 0
          ? <p className="muted">{t('code.wait')} <span className="num">{clock(left)}</span></p>
          : <button type="button" className="btn quiet" disabled={busy} onClick={() => { void resend(); }}>{t('code.again')}</button>}
        <button type="button" className="btn quiet" onClick={onOtherEmail}>{t('code.other')}</button>
      </div>
    </form>
  );
}
