import { useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { type DraftAsked, MOST_NOTE } from '../../supabase/functions/_shared/assistant/types.ts';
import { usePremium } from '../account/usePremium.ts';
import { limitOf } from '../ask/AssistantReply.tsx';
import type { AssistantStatus } from '../ask/useAssistant.ts';
import { dayName, dayOf, monthSaid, moveMonth } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { Ask, CheckForm } from '../market/CheckForm.tsx';
import { Area } from '../ui/Area.tsx';
import { Sheet } from '../ui/Sheet.tsx';

const SOUNDS = [['close', 'camp.ai.close'], ['direct', 'camp.ai.direct'], ['funny', 'camp.ai.funny']] as const;
/** How many a month there are with Premium. The server is the one who counts. */
const WITH_PREMIUM = 20;

/** Asks the assistant for the three ads: how they should sound, what is sent and how many times are left. */
export function DraftSheet({ status, onAsk }: { status: AssistantStatus; onAsk: (asked: Omit<DraftAsked, 'campaign'>) => void }) {
  const { t, locale } = useI18n();
  const navigate = useNavigate();
  const isFree = usePremium().data === false;
  const [tone, setTone] = useState<DraftAsked['tone']>('close');
  const [note, setNote] = useState('');
  const { drafts_used: used, drafts_most: most, drafts_again_on: again } = status;
  const limit = limitOf({ ...status, used, most, again_on: again });
  const month = dayOf(new Date()).slice(0, 7);
  return (
    <Sheet title={t('camp.ai')} onClose={() => { void navigate('?step=2', { replace: true, preventScrollReset: true }); }}>
      {limit !== undefined ? (
        <>
          <div className="aside said">
            <p><strong>{limit === 'month' ? t('camp.ai.none', { n: most, month: monthSaid(month, locale) }) : t(limit === 'cap' ? 'talk.no.cap' : 'camp.ai.today')}</strong></p>
            <p>{limit === 'month' ? t('camp.ai.none.until', { n: most, day: dayName(`${moveMonth(month, 1)}-01`, locale) }) : t('camp.ai.today.until', { day: dayName(String(again), locale) })}</p>
          </div>
          <p>{t('camp.ai.still')}</p>
          <div className="actions">
            <Link className="btn primary" to="?step=2" replace preventScrollReset>{t('camp.ai.mine')}</Link>
            {isFree && <Link className="btn quiet" to="/more/plan">{t('camp.ai.premium')}</Link>}
          </div>
        </>
      ) : (
        <>
          <p>{t('camp.ai.what')}</p>
          <CheckForm problem={() => null} onDone={() => undefined} save={() => { onAsk({ tone, note: note.trim() }); return Promise.resolve(null); }}
            buttons={() => <button type="submit" className="btn primary">{t('camp.ai.go')}</button>}>
            {() => (
              <>
                <Ask question={t('camp.ai.sound')} options={SOUNDS} chosen={tone} onPick={setTone} />
                <Area label={t('camp.ai.note')} rows={3} maxLength={MOST_NOTE} value={note} hint={t('camp.ai.note.hint')} onChange={({ target }) => { setNote(target.value); }} />
                <div className="aside said">
                  <p><strong>{t('camp.ai.sent')}</strong></p>
                  <p>{t('camp.ai.sent.what')} <Link to="/privacy">{t('camp.ai.sent.who')}</Link></p>
                </div>
              </>
            )}
          </CheckForm>
          <p className="muted small">{t('camp.ai.left', { n: most - used, most })}{isFree && ` ${t('camp.ai.left.premium', { n: WITH_PREMIUM })}`}</p>
        </>
      )}
    </Sheet>
  );
}
