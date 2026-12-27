import { useState } from 'react';
import { Link } from 'react-router';

import type { Named } from '../../supabase/functions/_shared/assistant/types.ts';
import { usePremium } from '../account/usePremium.ts';
import { limitOf } from '../ask/AssistantReply.tsx';
import { NoMore } from '../ask/NoMore.tsx';
import { type SeenReply, useAskPhoto, useAssistantStatus } from '../ask/useAssistant.ts';
import { useI18n } from '../i18n/index.ts';
import { focusUnlessWriting } from '../ui/focusHere.ts';

/** How many a month there are with Premium. The server is the one who counts. */
const WITH_PREMIUM = 100;

/** Asks what product is in the photo, while the assistant is on. It leaves the device only with this button, under the words that say where it goes. */
export function Recognize({ photo, onNamed }: { photo: string; onNamed: (named: Named) => void }) {
  const { t } = useI18n();
  const status = useAssistantStatus().data;
  const isFree = usePremium().data === false;
  const look = useAskPhoto();
  const [reply, setReply] = useState<'waiting' | Exclude<SeenReply, Named> | null>(null);
  const isWaiting = reply === 'waiting';
  const ask = async () => {
    if (isWaiting) return;
    setReply('waiting');
    const said = await look({ photo });
    if (said.kind === 'named') onNamed(said);
    else setReply(said);
  };

  if (reply !== null && !isWaiting && reply.kind === 'refused') return <p ref={focusUnlessWriting} tabIndex={-1}>{t('camera.ai.unclear')}</p>;
  // The money of everyone isn't in the status: only this answer says it is used up.
  if (reply !== null && !isWaiting && reply.why === 'cap') return <p ref={focusUnlessWriting} tabIndex={-1}>{t('talk.no.cap')}</p>;
  const failed = reply !== null && !isWaiting && <p ref={focusUnlessWriting} tabIndex={-1}>{t(reply.why === 'offline' ? 'camera.ai.offline' : 'camera.ai.failed')}</p>;
  if (status?.is_on !== true) return failed;
  const { photos_used: used, photos_most: most, photos_again_on: again } = status;
  const limit = limitOf({ ...status, used, most, again_on: again });
  if (limit !== undefined && !isWaiting) {
    return (
      <>
        <NoMore limit={limit} most={most} again={again} />
        {isFree && <div className="actions"><Link className="btn quiet" to="/more/plan">{t('camp.ai.premium')}</Link></div>}
      </>
    );
  }
  return (
    <>
      {failed}
      <p>{t('camera.ai.sent')} <Link to="/privacy">{t('camera.ai.more')}</Link></p>
      <div className="actions"><button type="button" className="btn primary" aria-disabled={isWaiting} onClick={() => { void ask(); }}>{t('camera.ai')}</button></div>
      <p className="muted small" role="status">{isWaiting ? t('camera.ai.looking') : `${t('camp.ai.left', { n: most - used, most })}${isFree ? ` ${t('camp.ai.left.premium', { n: WITH_PREMIUM })}` : ''}`}</p>
    </>
  );
}
