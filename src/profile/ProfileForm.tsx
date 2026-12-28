import { type SyntheticEvent, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import { ChannelPicks, ExperienceChoices, Group, NichePicks } from './choices.tsx';
import { type Profile, type ProfileUpdate, type SaveError, useSaveProfile } from './useProfile.ts';

export function ProfileForm({ profile, onSaved }: { profile: Profile; onSaved: () => void }) {
  const { t } = useI18n();
  const save = useSaveProfile();
  const { busy, error, run } = useTask<SaveError>();
  // Only what changed here: the rest follows the profile, which another device may have moved on.
  const [changed, setChanged] = useState<Pick<ProfileUpdate, 'display_name' | 'sells_on' | 'niches_liked' | 'niches_never' | 'experience'>>({});
  const { display_name: name, sells_on: channels, niches_liked, niches_never, experience } = { ...profile, ...changed };
  const change = (part: typeof changed) => { setChanged({ ...changed, ...part }); };

  const submit = (event: SyntheticEvent) => {
    event.preventDefault();
    void run(async () => {
      const failure = await save({ ...changed, ...(changed.display_name !== undefined && { display_name: changed.display_name?.trim() || null }) });
      if (failure === null) onSaved();
      return failure;
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <Field label={t('profile.name')} name="name" autoComplete="given-name" maxLength={60} value={name ?? ''} onChange={(event) => { change({ display_name: event.target.value }); }} />
      <Group title={t('profile.channels')}><ChannelPicks chosen={channels} onChange={(sells_on) => { change({ sells_on }); }} /></Group>
      <NichePicks niches={{ niches_liked, niches_never }} onChange={change} />
      <Group title={t('profile.xp')}><ExperienceChoices chosen={experience} onChange={(chosen) => { change({ experience: chosen }); }} /></Group>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t('profile.save')}</button></div>
    </form>
  );
}
