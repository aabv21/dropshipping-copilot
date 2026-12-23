import { type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { enabledProviders, supabase } from '../lib/supabase.ts';
import { Field } from '../ui/Field.tsx';
import { solveCaptcha } from './captcha.ts';
import { CodeForm } from './CodeForm.tsx';
import { type AuthErrorKey, requestCode, toAuthErrorKey } from './emailAuth.ts';
import { ExampleSale } from './ExampleSale.tsx';

const PROVIDERS = ['google', 'apple'] as const;

export function SignInScreen({ returnError }: { returnError: AuthErrorKey | null }) {
  const { locale, t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const captchaPlace = useRef<HTMLDivElement>(null);
  const [email, setEmail] = useState('');
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [error, setError] = useState(returnError);
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<ReadonlyMap<string, boolean>>(new Map());

  useEffect(() => {
    // Without an answer only the email is offered, which always works.
    enabledProviders().then(setProviders, () => undefined);
  }, []);

  const sendCode = () => requestCode(supabase, { email, locale, captcha: () => (captchaPlace.current === null ? Promise.reject(new Error('not on screen')) : solveCaptcha(captchaPlace.current)) });
  const submit = async (event: SyntheticEvent) => {
    event.preventDefault();
    setBusy(true);
    const failure = await sendCode();
    setBusy(false);
    setError(failure);
    if (failure === null) setStep('code');
    else input.current?.focus();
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
        {step === 'code' ? (
          <CodeForm email={email.trim()} onResend={sendCode} onOtherEmail={() => { setStep('email'); }} />
        ) : (
          <form className="form" noValidate onSubmit={(event) => { void submit(event); }}>
            <h1>{t('signin.title')}</h1>
            <p>{t('signin.how')}</p>
            <Field ref={input} label={t('signin.email')} error={error === null ? null : t(error)} type="email" name="email" autoComplete="email" spellCheck={false}
              value={email} onChange={(event) => { setEmail(event.target.value); setError(null); }} />
            <button type="submit" className="btn primary full" disabled={busy}>{t('signin.send')}</button>
            {offered.length > 0 && <p className="or muted">{t('signin.or')}</p>}
            {offered.map((provider) => <button key={provider} type="button" className="btn full" onClick={() => { void leaveFor(provider); }}>{t(`signin.${provider}`)}</button>)}
            <p className="muted small">{t('signin.invited')}</p>
          </form>
        )}
        <div ref={captchaPlace} />
      </main>
      <aside className={`beside ${step === 'code' ? 'wide-only' : ''}`}><ExampleSale /></aside>
    </div>
  );
}
