import { useState } from 'react';

import type { MessageKey } from '../i18n/index.ts';
import { useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import { type Profile, useSaveProfile } from '../profile/useProfile.ts';
import { Sheet } from '../ui/Sheet.tsx';

const KINDS = [
  ['notify_limit', 'notices.limit'], ['notify_late', 'notices.late'], ['notify_done', 'notices.done'], ['notify_week', 'notices.week'],
] as const satisfies readonly (readonly [keyof Profile, MessageKey])[];

/** What the person is told, here and on their phone. */
export function ChooseSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  const { notify_limit, notify_late, notify_done, notify_week } = profile;
  const [chosen, setChosen] = useState({ notify_limit, notify_late, notify_done, notify_week });
  return (
    <Sheet title={t('notices.what')} onClose={onClose}>
      <CheckForm problem={() => null} save={() => save(chosen)} onDone={onClose} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
        {() => (
          <div>
            {KINDS.map(([kind, label]) => (
              <label key={kind} className="switch"><span>{t(label)}</span><input type="checkbox" checked={chosen[kind]} onChange={({ target }) => { setChosen({ ...chosen, [kind]: target.checked }); }} /></label>
            ))}
          </div>
        )}
      </CheckForm>
    </Sheet>
  );
}
