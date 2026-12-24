import { useState } from 'react';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import { type Profile, useSaveProfile } from '../profile/useProfile.ts';
import { Field } from '../ui/Field.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { usePush } from './push.ts';
import { ThisDevice } from './ThisDevice.tsx';

const KINDS = [
  ['notify_limit', 'notices.limit'], ['notify_late', 'notices.late'], ['notify_done', 'notices.done'], ['notify_week', 'notices.week'],
] as const satisfies readonly (readonly [keyof Profile, MessageKey])[];

/** What the person is told, here and on their phone. */
export function ChooseSheet({ profile, onClose }: { profile: Profile; onClose: () => void }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  // Without the phone, there is no night to respect and nothing to hide.
  const push = usePush() ?? null;
  const { notify_limit, notify_late, notify_done, notify_week, notify_details, quiet_from, quiet_to } = profile;
  // The database adds the seconds.
  const [chosen, setChosen] = useState({ notify_limit, notify_late, notify_done, notify_week, notify_details, quiet_from: quiet_from.slice(0, 5), quiet_to: quiet_to.slice(0, 5) });
  const isTimed = chosen.quiet_from !== '' && chosen.quiet_to !== '';
  const toggle = ([kind, label]: readonly [(typeof KINDS)[number][0] | 'notify_details', MessageKey]) => (
    <label key={kind} className="switch"><span>{t(label)}</span><input type="checkbox" checked={chosen[kind]} onChange={({ target }) => { setChosen({ ...chosen, [kind]: target.checked }); }} /></label>
  );
  return (
    <Sheet title={t('notices.what')} onClose={onClose}>
      <CheckForm problem={() => (isTimed ? null : { text: t('push.quiet.missing') })} save={() => save(chosen)} onDone={onClose} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
        {() => (
          <>
            <div>{KINDS.map(toggle)}</div>
            {push !== null && (
              <>
                <fieldset>
                  <legend>{t('push.quiet')}</legend>
                  <div className="pair">
                    <Field label={t('push.quiet.from')} type="time" value={chosen.quiet_from} onChange={({ target }) => { setChosen({ ...chosen, quiet_from: target.value }); }} />
                    <Field label={t('push.quiet.to')} type="time" value={chosen.quiet_to} onChange={({ target }) => { setChosen({ ...chosen, quiet_to: target.value }); }} />
                  </div>
                </fieldset>
                {toggle(['notify_details', 'push.details'])}
              </>
            )}
          </>
        )}
      </CheckForm>
      {push !== null && <section className="aside said"><h3>{t('push.here')}</h3><ThisDevice state={push} /></section>}
    </Sheet>
  );
}
