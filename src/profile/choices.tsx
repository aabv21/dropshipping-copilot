import { type ReactNode, useId } from 'react';

import { CHANNELS, EXPERIENCES, NICHES } from '../../supabase/functions/_shared/niches.ts';
import { useI18n } from '../i18n/index.ts';

const toggled = (list: readonly string[], key: string) => (list.includes(key) ? list.filter((item) => item !== key) : [...list, key]);

export function Group({ title, children }: { title: string; children: ReactNode }) {
  return <fieldset><legend>{title}</legend>{children}</fieldset>;
}

export function ChannelPicks({ chosen, onChange }: { chosen: readonly string[]; onChange: (chosen: string[]) => void }) {
  const { t } = useI18n();
  return (
    <div className="pick">
      {CHANNELS.map((key) => (
        <label key={key}><input type="checkbox" checked={chosen.includes(key)} onChange={() => { onChange(toggled(chosen, key)); }} />{t(`channel.${key}`)}</label>
      ))}
    </div>
  );
}

export type Niches = { niches_liked: string[]; niches_never: string[] };

/** Two lists that can't share a niche: choosing it in one takes it out of the other. */
export function NichePicks({ niches, onChange }: { niches: Niches; onChange: (niches: Niches) => void }) {
  const { t } = useI18n();
  const picks = (own: keyof Niches, other: keyof Niches) => (
    <div className="pick">
      {NICHES.map((key) => (
        <label key={key}>
          <input type="checkbox" checked={niches[own].includes(key)}
            onChange={() => { onChange({ ...niches, [own]: toggled(niches[own], key), [other]: niches[other].filter((item) => item !== key) }); }} />
          {t(`niche.${key}`)}
        </label>
      ))}
    </div>
  );
  return (
    <>
      <Group title={t('niches.liked')}>{picks('niches_liked', 'niches_never')}</Group>
      <Group title={t('niches.never')}>{picks('niches_never', 'niches_liked')}</Group>
    </>
  );
}

export function ExperienceChoices({ chosen, onChange }: { chosen: string | null; onChange: (chosen: string) => void }) {
  const { t } = useI18n();
  const name = useId();
  return (
    <div className="choices">
      {EXPERIENCES.map((key) => (
        <label key={key} className="choice">
          <input type="radio" name={name} checked={chosen === key} onChange={() => { onChange(key); }} />
          <span><strong>{t(`xp.${key}`)}</strong><span className="muted">{t(`xp.${key}.text`)}</span></span>
        </label>
      ))}
    </div>
  );
}
