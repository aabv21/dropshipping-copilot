import { useState } from 'react';

import { dayOf, dayShort } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useProfile, useSaveProfile } from '../profile/useProfile.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { Ask, CheckForm } from './CheckForm.tsx';
import { type Check, useWriteCheck } from './useChecks.ts';

/** The same reasons the table accepts. */
const REASONS = [['like', 'dismiss.like'], ['many', 'dismiss.many'], ['supplier', 'dismiss.supplier'], ['kind', 'dismiss.kind'], ['other', 'dismiss.other']] as const;
type Reason = (typeof REASONS)[number][0];
const SAID: ReadonlyMap<string, MessageKey> = new Map(REASONS);

/** Putting a product aside asks why, so the next ones can be better. `onDone` is for when it was put aside, not for closing the panel. */
export function DismissSheet({ check, onDone, onClose }: { check: Check; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { data: profile } = useProfile();
  const saveProfile = useSaveProfile();
  const { save } = useWriteCheck();
  const [why, setWhy] = useState<Reason>();

  const dismiss = async (): Promise<MessageKey | null> => {
    if (why === 'kind') {
      if (profile === undefined) return 'save.failed';
      const failure = await saveProfile({ niches_never: [...new Set([...profile.niches_never, check.niche])], niches_liked: profile.niches_liked.filter((niche) => niche !== check.niche) });
      if (failure !== null) return failure;
    }
    return save(check.id, { dismissed_on: dayOf(new Date()), dismissed_why: why ?? null });
  };
  return (
    <Sheet title={t('dismiss.title')} onClose={onClose}>
      <CheckForm problem={() => (why === undefined ? { text: t('dismiss.missing') } : null)} save={dismiss} onDone={onDone} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('dismiss.do')}</button>}>
        {() => (
          <Ask question={check.name} options={REASONS} chosen={why} onPick={setWhy}>
            {why === 'kind' && <p className="muted small">{t('dismiss.kind.what', { niche: t(`niche.${check.niche}`) })}</p>}
          </Ask>
        )}
      </CheckForm>
    </Sheet>
  );
}

/** When and why a product was put aside, and the way back. `onBack` moves the focus, because this goes away. */
export function Dismissed({ check, label, onBack }: { check: Check; label?: string; onBack: () => void }) {
  const { locale, t } = useI18n();
  const { save } = useWriteCheck();
  const { busy, error, run } = useTask<MessageKey>();
  if (check.dismissed === null) return null;
  const { day, why } = check.dismissed;
  return (
    <>
      <div className="row">
        <p>{t('dismiss.said', { day: dayShort(day, locale), why: t(SAID.get(why) ?? 'dismiss.other') })}</p>
        <button type="button" className="btn" aria-label={label} aria-disabled={busy} onClick={() => {
          void run(async () => {
            const failure = await save(check.id, { dismissed_on: null, dismissed_why: null });
            if (failure === null) onBack();
            return failure;
          });
        }}>{t('dismiss.undo')}</button>
      </div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}
