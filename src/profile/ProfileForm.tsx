import { type SyntheticEvent, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import { ChannelPicks, ExperienceChoices, Group, NichePicks } from './choices.tsx';
import { type Profile, type SaveError, useSaveProfile } from './useProfile.ts';

export function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  const { busy, error, run } = useTask<SaveError>();
  const [name, setName] = useState(profile.display_name ?? '');
  const [channels, setChannels] = useState(profile.sells_on);
  const [niches, setNiches] = useState({ niches_liked: profile.niches_liked, niches_never: profile.niches_never });
  const [experience, setExperience] = useState(profile.experience);

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void run(async () => {
      const failure = await save({ display_name: name.trim() || null, sells_on: channels, ...niches, experience });
      if (failure === null) onSaved();
      return failure;
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <Field label={t('profile.name')} name="name" autoComplete="given-name" maxLength={60} value={name} onChange={(event) => { setName(event.target.value); }} />
      <Group title={t('profile.channels')}><ChannelPicks chosen={channels} onChange={setChannels} /></Group>
      <NichePicks niches={niches} onChange={setNiches} />
      <Group title={t('profile.xp')}><ExperienceChoices chosen={experience} onChange={setExperience} /></Group>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t('profile.save')}</button></div>
    </form>
  );
}
