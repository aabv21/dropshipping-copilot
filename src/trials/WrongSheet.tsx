import { useState } from 'react';
import { Link } from 'react-router';

import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { useI18n } from '../i18n/index.ts';
import { draftOfCorrection } from '../lessons/drafts.ts';
import { LessonOffer } from '../lessons/LessonOffer.tsx';
import { Ask, CheckForm } from '../market/CheckForm.tsx';
import type { Check } from '../market/useChecks.ts';
import { useProfile } from '../profile/useProfile.ts';
import { Area } from '../ui/Area.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { snapshotOf, useWriteTest } from './useTests.ts';

/** The same ones the table accepts. */
const ABOUT = [['answer', 'wrong.answer'], ['price', 'wrong.price'], ['costs', 'wrong.costs'], ['not_here', 'wrong.not_here'], ['other', 'wrong.other']] as const;

/** Where the app was wrong about a product, in the words of whoever knows the place. */
export function WrongSheet({ check, verdict, onClose }: { check: Check; verdict: Verdict; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { data: profile } = useProfile();
  const { correct } = useWriteTest();
  const [id] = useState(() => crypto.randomUUID());
  const [about, setAbout] = useState<(typeof ABOUT)[number][0]>();
  const [note, setNote] = useState('');
  const [isKept, setIsKept] = useState(false);
  const typed = note.trim();
  const draft = about === undefined ? null : draftOfCorrection(about, typed, check, verdict, profile?.max_loss_per_test ?? null, i18n);
  return (
    <Sheet title={t('wrong.go')} onClose={onClose}>
      {isKept ? (
        <>
          <p ref={focusHere} tabIndex={-1}>{t('wrong.kept')}</p>
          {about === 'costs' && <div className="actions"><Link className="btn primary" to="?open=numbers" replace preventScrollReset>{t('money.change')}</Link></div>}
          {draft !== null && <LessonOffer draft={draft} note={typed} />}
        </>
      ) : (
        <>
          <p>{t('wrong.tell', { name: check.name })}</p>
          <CheckForm problem={() => (about === undefined ? { text: t('wrong.missing') } : null)} onDone={() => { setIsKept(true); }}
            save={() => correct({ id, product_id: check.id, about: about ?? 'other', note: typed === '' ? null : typed }, snapshotOf(check, verdict))}
            buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
            {() => (
              <>
                <Ask question={t('wrong.what')} options={ABOUT} chosen={about} onPick={setAbout} />
                <Area label={t('wrong.note')} rows={3} maxLength={500} value={note} onChange={({ target }) => { setNote(target.value); }} />
              </>
            )}
          </CheckForm>
        </>
      )}
    </Sheet>
  );
}
