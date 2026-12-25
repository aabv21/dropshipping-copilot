import { type SyntheticEvent, useState } from 'react';
import { useNavigate } from 'react-router';

import { ANSWER_MAX, type Answers } from '../../supabase/functions/_shared/campaign/write.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { Ask, type Problem } from '../market/CheckForm.tsx';
import { Area } from '../ui/Area.tsx';
import type { CampaignChange, CampaignRow } from './useCampaign.ts';
import { useLeaving } from './useLeaving.ts';

const CHANNELS = [['whatsapp', 'channel.whatsapp'], ['shop', 'camp.channel.shop']] as const satisfies readonly (readonly [Answers['channel'], MessageKey])[];
const YES_NO = [['yes', 'say.yes'], ['no', 'say.no']] as const;
const ARRIVES = (['1-2', '3-5', '6-10', '10+'] as const).map((days) => [days, `camp.days.${days}`] as const);

/** What the ads will be made of. */
export function AnswersStep({ campaign, save }: { campaign: CampaignRow | null; save: (change: CampaignChange) => Promise<MessageKey | null> }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  // Only what changed here: the rest follows what is saved, which another device may have moved on.
  const [typed, setTyped] = useState<Omit<CampaignChange, 'loss_limit' | 'daily'>>({});
  const saved = campaign ?? { problem: '', does: '', seen: '', brings: '', channel: null, on_delivery: null, arrives: null };
  const { problem, does, seen, brings, channel, on_delivery, arrives } = { ...saved, ...typed };
  const said = { problem: problem.trim(), does: does.trim(), seen: seen.trim(), brings: brings.trim(), channel, on_delivery, arrives };
  const { busy, error } = useLeaving((Object.keys(said) as (keyof typeof said)[]).some((part) => said[part] !== saved[part]), () => save(said));
  const [wrong, setWrong] = useState<Problem>(null);
  const change = (part: typeof typed) => {
    setTyped({ ...typed, ...part });
    setWrong(null);
  };

  const missing = (): Problem => {
    if (said.does === '') return { field: 'does', text: t('camp.does.missing') };
    if (channel === null) return { text: t('camp.channel.missing') };
    if (on_delivery === null) return { text: t('camp.paid.missing') };
    return arrives === null ? { text: t('camp.arrives.missing') } : null;
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = missing();
    setWrong(found);
    // Going on is leaving too: that is what saves it.
    if (found === null) void navigate('?step=2');
    else if (found.field !== undefined) (event.currentTarget.elements.namedItem(found.field) as HTMLElement).focus();
  };
  const problemSaid = wrong?.field === undefined ? wrong?.text ?? (error === null ? null : t(error)) : null;
  return (
    <form className="board" noValidate onSubmit={submit}>
      <section className="card bleed c7">
        <p className="muted">{t('camp.tell.what')}</p>
        <div className="form">
          <Area label={t('camp.problem')} name="problem" rows={2} maxLength={ANSWER_MAX} value={problem} onChange={({ target }) => { change({ problem: target.value }); }} />
          <Area label={t('camp.does')} name="does" rows={2} maxLength={ANSWER_MAX} value={does} error={wrong?.field === 'does' ? wrong.text : null} onChange={({ target }) => { change({ does: target.value }); }} />
          <Area label={t('camp.seen')} name="seen" rows={2} maxLength={ANSWER_MAX} value={seen} hint={t('camp.seen.what')} onChange={({ target }) => { change({ seen: target.value }); }} />
          <Area label={t('camp.brings')} name="brings" rows={2} maxLength={ANSWER_MAX} value={brings} onChange={({ target }) => { change({ brings: target.value }); }} />
        </div>
      </section>
      <section className="card c5">
        <div className="form">
          <Ask question={t('camp.channel')} options={CHANNELS} chosen={channel ?? undefined} onPick={(picked) => { change({ channel: picked }); }}><p className="tag">{t('camp.channel.what')}</p></Ask>
          <Ask question={t('camp.paid')} options={YES_NO} chosen={on_delivery === null ? undefined : on_delivery ? 'yes' : 'no'} onPick={(picked) => { change({ on_delivery: picked === 'yes' }); }} />
          <Ask question={t('camp.arrives')} options={ARRIVES} chosen={arrives ?? undefined} onPick={(picked) => { change({ arrives: picked }); }} />
          {problemSaid !== null && <p className="neg" role="alert">{problemSaid}</p>}
          <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t('camp.see')}</button></div>
        </div>
      </section>
    </form>
  );
}
