import { type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from 'react';

import { useSession } from '../auth/AuthProvider.tsx';
import { BudgetForm, type TypedBudget } from '../budget/BudgetForm.tsx';
import { useSuggestedBudget } from '../budget/useSuggestedBudget.ts';
import { useI18n } from '../i18n/index.ts';
import { FIRST_STEP_KEY } from '../lib/offlineCache.ts';
import { ChannelPicks, ExperienceChoices, NichePicks } from '../profile/choices.tsx';
import { type Profile, type ProfileUpdate, type SaveError, useCompleteOnboarding, useSaveProfile } from '../profile/useProfile.ts';
import { useTask } from '../ui/useTask.ts';

const STEPS = ['country', 'budget', 'channels', 'niches', 'xp'] as const;

/** The step left halfway on this device, or the first. */
function stepLeft(): number {
  const left = Number(localStorage.getItem(FIRST_STEP_KEY));
  return STEPS[left - 1] === undefined ? 1 : left;
}

/** One of the steps that may be skipped: saves what was chosen and goes on. */
function ChoiceStep({ save, onNext, onBack, action, children }: {
  save: () => Promise<SaveError | null>; onNext: () => Promise<SaveError | null>; onBack: () => void; action: string; children: ReactNode;
}) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<SaveError>();
  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void run(async () => (await save()) ?? onNext());
  };
  return (
    <form className="form" onSubmit={submit}>
      {children}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" aria-disabled={busy}>{action}</button>
        <button type="button" className="btn" aria-disabled={busy} onClick={() => { void run(onNext); }}>{t('step.skip')}</button>
        <button type="button" className="btn quiet" onClick={onBack}>{t('step.back')}</button>
      </div>
    </form>
  );
}

export function OnboardingScreen({ profile }: { profile: Profile }) {
  const { t } = useI18n();
  const { email, signOut } = useSession();
  const save = useSaveProfile();
  const complete = useCompleteOnboarding();
  // Asked for from the first step, so it is there by the second.
  const suggestion = useSuggestedBudget();
  const [step, setStep] = useState(stepLeft);
  // Only what changed here: the rest follows the profile, which another device may have moved on.
  const budget = useState<TypedBudget>({});
  const [picked, setPicked] = useState<Pick<ProfileUpdate, 'sells_on' | 'niches_liked' | 'niches_never' | 'experience'>>({});
  const { sells_on: channels, niches_liked, niches_never, experience } = { ...profile, ...picked };
  const niches = { niches_liked, niches_never };
  const pick = (change: typeof picked) => { setPicked({ ...picked, ...change }); };

  const title = useRef<HTMLHeadingElement>(null);
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    title.current?.focus();
  }, [step]);

  const go = (to: number) => {
    localStorage.setItem(FIRST_STEP_KEY, String(to));
    setStep(to);
  };
  const next = async () => {
    if (step < STEPS.length) {
      go(step + 1);
      return null;
    }
    const failure = await complete();
    if (failure === null) localStorage.removeItem(FIRST_STEP_KEY);
    return failure;
  };
  const back = () => { go(step - 1); };
  const name = STEPS[step - 1] ?? 'country';

  return (
    <div className="app door">
      <main className="main">
        <p className="brand" translate="no">Dropshipping Copilot</p>
        <div className="progress">
          <p className="muted small" id="progress">{t('step.at', { n: step, total: STEPS.length })}</p>
          <progress value={step} max={STEPS.length} aria-labelledby="progress" />
        </div>
        <h1 ref={title} id="step" tabIndex={-1}>{t(name === 'budget' ? 'budget.ask' : `${name}.title`)}</h1>
        <p>{t(`${name}.why`)}</p>
        {name === 'country' && (
          <>
            <fieldset className="card" aria-labelledby="step">
              <label className="choice">
                <input type="radio" name="country" defaultChecked />
                <span><strong>{t('country.co')}</strong><span className="muted">{t('country.cop')}</span></span>
              </label>
              <p className="muted small">{t('country.later')}</p>
            </fieldset>
            <div className="actions"><button type="button" className="btn primary" onClick={() => { void next(); }}>{t('step.next')}</button></div>
            <p className="row small long"><span className="muted">{t('account.as')} <strong>{email}</strong></span><button type="button" className="btn quiet" onClick={() => { void signOut(); }}>{t('account.out')}</button></p>
          </>
        )}
        {name === 'budget' && (
          <>
            {suggestion === undefined && <p role="status">{t('budget.asking')}</p>}
            {suggestion === null && <p>{t('budget.norate')}</p>}
            <BudgetForm profile={profile} suggestion={suggestion} draft={budget} action={t('step.next')} onSaved={() => { void next(); }}>
              <button type="button" className="btn quiet" onClick={back}>{t('step.back')}</button>
            </BudgetForm>
          </>
        )}
        {name === 'channels' && (
          <ChoiceStep key={name} save={() => save({ sells_on: channels })} onNext={next} onBack={back} action={t('step.next')}>
            <fieldset className="card" aria-labelledby="step"><ChannelPicks chosen={channels} onChange={(sells_on) => { pick({ sells_on }); }} /></fieldset>
          </ChoiceStep>
        )}
        {name === 'niches' && (
          <ChoiceStep key={name} save={() => save(niches)} onNext={next} onBack={back} action={t('step.next')}>
            <div className="card"><NichePicks niches={niches} onChange={pick} /></div>
          </ChoiceStep>
        )}
        {name === 'xp' && (
          <ChoiceStep key={name} save={() => save({ experience })} onNext={next} onBack={back} action={t('step.finish')}>
            <fieldset className="card" aria-labelledby="step"><ExperienceChoices chosen={experience} onChange={(chosen) => { pick({ experience: chosen }); }} /></fieldset>
          </ChoiceStep>
        )}
      </main>
    </div>
  );
}
