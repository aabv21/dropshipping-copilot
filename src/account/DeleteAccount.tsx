import { type SyntheticEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router';

import { useSession } from '../auth/AuthProvider.tsx';
import { solveCaptcha } from '../auth/captcha.ts';
import { type AuthErrorKey, requestCode, verifyCode } from '../auth/emailAuth.ts';
import { useI18n } from '../i18n/index.ts';
import { supabase } from '../lib/supabase.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import { deleteMyAccount } from './accountApi.ts';
import { ExportButton } from './ExportButton.tsx';

export function DeleteAccount({ onKeep }: { onKeep: () => void }) {
  const { locale, t } = useI18n();
  const { email, forget } = useSession();
  const navigate = useNavigate();
  const { busy, error, run } = useTask<AuthErrorKey | 'delete.type'>();
  const [word, setWord] = useState('');
  const [code, setCode] = useState('');
  const [codeSent, setCodeSent] = useState(false);
  const wordInput = useRef<HTMLInputElement>(null);
  const codeInput = useRef<HTMLInputElement>(null);
  const captchaPlace = useRef<HTMLDivElement>(null);

  const erase = async () => {
    if (word.trim().toLocaleUpperCase() !== t('delete.word')) {
      wordInput.current?.focus();
      return 'delete.type';
    }
    if (codeSent) {
      const wrong = await verifyCode(supabase, email ?? '', code);
      if (wrong !== null) {
        codeInput.current?.focus();
        return wrong;
      }
      // Each code works once: if what follows fails, the next try goes on without it.
      setCodeSent(false);
      setCode('');
    }
    const failure = await deleteMyAccount();
    if (failure === 'reauth_required') {
      const place = captchaPlace.current;
      const unsent = await requestCode(supabase, { email: email ?? '', locale, captcha: () => (place === null ? Promise.reject(new Error('not on screen')) : solveCaptcha(place)) });
      if (unsent === null) setCodeSent(true);
      return unsent;
    }
    if (failure !== null) return failure;
    await navigate('/', { replace: true });
    await forget();
    return null;
  };

  const atWord = error === 'delete.type';
  const atCode = codeSent && error === 'auth.error.code';
  return (
    <form className="form" noValidate onSubmit={(event: SyntheticEvent) => { event.preventDefault(); void run(erase); }}>
      <p>{t('delete.what')}</p>
      <ExportButton label={t('delete.export')} />
      <Field ref={wordInput} label={t('delete.confirm', { word: t('delete.word') })} name="word" autoComplete="off" autoCapitalize="characters" spellCheck={false}
        error={atWord ? t('delete.type', { word: t('delete.word') }) : null} value={word} onChange={(event) => { setWord(event.target.value); }} />
      {codeSent ? (
        <>
          <p className="long">{t('code.sent')} <strong>{email}</strong>. {t('code.spam')}</p>
          <Field ref={codeInput} label={t('code.label')} className="big code" name="code" inputMode="numeric" autoComplete="one-time-code" autoFocus
            error={atCode ? t(error) : null} value={code} onChange={(event) => { setCode(event.target.value); }} />
        </>
      ) : <p className="muted small">{t('delete.code')}</p>}
      <div ref={captchaPlace} />
      {error !== null && !atWord && !atCode && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="btn danger" aria-disabled={busy}>{t('account.delete')}</button>
        <button type="button" className="btn" onClick={onKeep}>{t('delete.keep')}</button>
      </div>
    </form>
  );
}
