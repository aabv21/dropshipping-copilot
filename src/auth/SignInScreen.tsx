import { type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { enabledProviders, supabase } from '../lib/supabase.ts';
import { Field } from '../ui/Field.tsx';
import { solveCaptcha } from './captcha.ts';
import { CodeForm } from './CodeForm.tsx';
import { forgetCodeSent, keepCodeSent, readCodeSent } from './codeSent.ts';
import { type AuthErrorKey, requestCode, toAuthErrorKey } from './emailAuth.ts';
import { ExampleSale } from './ExampleSale.tsx';

const PROVIDERS = ['google', 'apple'] as const;

/** `notice` is something that has just happened and has to be said here. */
export function SignInScreen({ returnError, notice = null }: { returnError: AuthErrorKey | null; notice?: string | null }) {
  const { locale, t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const captchaPlace = useRef<HTMLDivElement>(null);
  const [sent, setSent] = useState(readCodeSent);
  const [email, setEmail] = useState(sent?.email ?? '');
  const [error, setError] = useState(returnError);
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<ReadonlyMap<string, boolean>>(new Map());

  useEffect(() => {
    // It takes the place of any screen, however far down the person was.
    window.scrollTo(0, 0);
    // Without an answer only the email is offered, which always works.
    enabledProviders().then(setProviders, () => undefined);
  }, []);

  const sendCode = async () => {
    const failure = await requestCode(supabase, { email, locale, captcha: () => (captchaPlace.current === null ? Promise.reject(new Error('not on screen')) : solveCaptcha(captchaPlace.current)) });
    if (failure === null) setSent(keepCodeSent(email.trim()));
    return failure;
  };
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const failure = await sendCode();
    setBusy(false);
    setError(failure);
    if (failure !== null) input.current?.focus();
  };
  const leaveFor = async (provider: (typeof PROVIDERS)[number]) => {
    const { error: failure } = await supabase.auth.signInWithOAuth({ provider, options: { redirectTo: location.origin } });
    if (failure !== null) setError(toAuthErrorKey(failure));
  };
  const offered = PROVIDERS.filter((provider) => providers.get(provider) === true);

  return (
    <div className="app door split">
      <main className="main">
        <p className="brand" translate="no">Dropshipping Copilot</p>
        {notice !== null && <p className="notice" role="status">{notice}</p>}
        {sent !== null ? (
          <CodeForm sent={sent} onResend={sendCode} onOtherEmail={() => { forgetCodeSent(); setSent(null); }} />
        ) : (
          <form className="form" noValidate onSubmit={(event) => { void submit(event); }}>
            <h1>{t('signin.title')}</h1>
            <p>{t('signin.how')}</p>
            <Field ref={input} label={t('signin.email')} error={error === null ? null : t(error)} type="email" name="email" autoComplete="email" spellCheck={false}
              value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} />
            <button type="submit" className="btn primary full" disabled={busy}>{t('signin.send')}</button>
            {offered.length > 0 && <p className="or muted">{t('signin.or')}</p>}
            {offered.map((provider) => <button key={provider} type="button" className="btn full" onClick={() => { void leaveFor(provider); }}>{t(`signin.${provider}`)}</button>)}
            <p className="muted small">{t('signin.invited')} <a href="/privacy">{t('signin.privacy')}</a></p>
            <p className="muted small">{t('signin.agree')} <a href="/terms">{t('signin.terms')}</a>.</p>
          </form>
        )}
        <div ref={captchaPlace} />
      </main>
      <aside className={`beside ${sent === null ? '' : 'wide-only'}`}><ExampleSale /></aside>
    </div>
  );
}
