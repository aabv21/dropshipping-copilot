import { useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { type Answers, TEXT_MAX, TITLE_MAX } from '../../supabase/functions/_shared/campaign/write.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import type { Check } from '../market/useChecks.ts';
import { useWriteTest } from '../trials/useTests.ts';
import { Area } from '../ui/Area.tsx';
import { Field } from '../ui/Field.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { AdNotes } from './AdNotes.tsx';
import { AdView } from './AdView.tsx';
import type { ShownAd } from './useCampaign.ts';
import type { Draft, Drafts as Written } from './useDrafts.ts';

/** Changes the words of an ad that isn't used yet. */
function ChangeSheet({ draft, title: name, onSave, onClose }: { draft: Draft; title: string; onSave: (draft: Draft) => void; onClose: () => void }) {
  const { t } = useI18n();
  const [text, setText] = useState(draft.text);
  const [title, setTitle] = useState(draft.title);
  const said = { text: text.trim(), title: title.replace(/\s+/g, ' ').trim() };
  return (
    <Sheet title={name} onClose={onClose}>
      <CheckForm onDone={onClose}
        problem={() => (said.text === '' ? { field: 'text', text: t('camp.text.missing') } : said.title === '' ? { field: 'title', text: t('camp.title.missing') } : null)}
        save={() => {
          if (said.text !== draft.text || said.title !== draft.title) onSave({ ...draft, ...said, written_by: 'person' });
          return Promise.resolve(null);
        }}
        buttons={() => <button type="submit" className="btn primary">{t('guide.save.one')}</button>}>
        {(errorOf) => (
          <>
            <Area label={t('camp.text')} name="text" lang="es" rows={6} maxLength={TEXT_MAX} value={text} error={errorOf('text')} onChange={({ target }) => { setText(target.value); }} />
            <Field label={t('camp.title')} name="title" lang="es" maxLength={TITLE_MAX} autoComplete="off" value={title} error={errorOf('title')} onChange={({ target }) => { setTitle(target.value); }} />
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}

/** What the assistant got wrong, in the words of the person. That ad isn't used. */
function WrongAdSheet({ draft: { text, title }, angle, productId, onDone, onClose }: { draft: Draft; angle: ShownAd['angle']; productId: string; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { correct } = useWriteTest();
  const [id] = useState(() => crypto.randomUUID());
  const [note, setNote] = useState('');
  return (
    <Sheet title={t('wrong.go')} onClose={onClose}>
      <p>{t('camp.ai.wrong')}</p>
      <CheckForm problem={() => null} onDone={onDone} save={() => correct({ id, product_id: productId, about: 'ad', note: note.trim() === '' ? null : note.trim() }, { ad: { angle, text, title } })}
        buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
        {() => <Area label={t('wrong.note')} rows={3} maxLength={500} value={note} onChange={({ target }) => { setNote(target.value); }} />}
      </CheckForm>
    </Sheet>
  );
}

/** What the assistant wrote, beside what stays as it was. Nothing of it is used until the person says so. */
export function Drafts({ drafts: { ads: written, unfit }, ads, check: { id: productId, costs: { price } }, channel, photo, isNew, keep, saveAds, onDone }: {
  drafts: Written; /** Theirs, in the order they are shown. */ ads: readonly ShownAd[]; check: Check; channel: Answers['channel']; photo: string | null;
  /** They were waiting for it on this page. */ isNew: boolean;
  keep: (drafts: Written | null) => void; saveAds: (ads: readonly ShownAd[]) => Promise<MessageKey | null>; onDone: (what: MessageKey) => void;
}) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { busy, error, run } = useTask<MessageKey>();
  const [dropped, setDropped] = useState<number>();
  const draftOf = (number: number) => written.find((draft) => draft.number === number);
  const close = () => { void navigate('?step=2', { replace: true, preventScrollReset: true }); };
  const finish = (what: MessageKey) => { keep(null); onDone(what); };
  const use = () => {
    void run(async () => {
      const failure = await saveAds(ads.flatMap((ad) => { const draft = draftOf(ad.number); return draft === undefined ? [] : [{ ...ad, ...draft, used: true }]; }));
      if (failure === null) finish('camp.ai.used');
      return failure;
    });
  };
  const asked = Number(params.get('ad'));
  const opened = { draft: draftOf(asked), ad: ads.find(({ number }) => number === asked) };
  return (
    <>
      <section className="card bleed">
        <h2 ref={isNew ? focusHere : undefined} tabIndex={-1}>{t('camp.ai.wrote')}</h2>
        <p>{t('camp.ai.read')}{unfit > 0 && ` ${t(unfit === 1 ? 'camp.ai.unfit.one' : 'camp.ai.unfit.other')}`}</p>
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions">
          <button type="button" className="btn primary" aria-disabled={busy} onClick={use}>{t(written.length === 1 ? 'camp.ai.use.one' : written.length === 2 ? 'camp.ai.use.two' : 'camp.ai.use.all')}</button>
          <button type="button" className="btn" aria-disabled={busy} onClick={() => { finish('camp.ai.kept'); }}>{t('camp.ai.keep')}</button>
        </div>
      </section>
      <div className="pairs three">
        {ads.map(({ number, angle, text, title }) => {
          const name = t(`camp.angle.${angle}`);
          const draft = draftOf(number);
          if (draft === undefined) {
            return (
              <section className="card" key={number}>
                <div className="said">
                  <h2>{name}</h2>
                  {dropped === number ? <p ref={focusHere} tabIndex={-1}>{t('camp.ai.dropped')}</p> : <p className="muted">{t('camp.ai.yours')}</p>}
                </div>
                <AdView text={text} title={title} channel={channel} photo={photo} />
              </section>
            );
          }
          const link = (label: MessageKey, sheet: string) => ({ to: `?step=2&open=${sheet}&ad=${String(number)}`, preventScrollReset: true, 'aria-label': t('guide.which', { do: t(label), step: name }) });
          return (
            <section className="draft" key={number}>
              <h2>{name}</h2>
              <AdView text={draft.text} title={draft.title} channel={channel} photo={photo} />
              <AdNotes ad={draft} price={price} />
              <div className="actions">
                <Link className="btn" {...link('camp.change', 'change')}><Icon name="edit" />{t('camp.change')}</Link>
                <Link className="btn quiet" {...link('wrong.go', 'wrong')}>{t('wrong.go')}</Link>
              </div>
            </section>
          );
        })}
      </div>
      {opened.draft !== undefined && opened.ad !== undefined && params.get('open') === 'change' && (
        <ChangeSheet draft={opened.draft} title={t(`camp.angle.${opened.ad.angle}`)} onClose={close}
          onSave={(changed) => { keep({ unfit, ads: written.map((one) => (one.number === changed.number ? changed : one)) }); }} />
      )}
      {opened.draft !== undefined && opened.ad !== undefined && params.get('open') === 'wrong' && (
        <WrongAdSheet draft={opened.draft} angle={opened.ad.angle} productId={productId} onClose={close} onDone={() => {
          setDropped(asked);
          if (written.length === 1) onDone('camp.ai.dropped');
          keep({ unfit, ads: written.filter(({ number }) => number !== asked) });
          close();
        }} />
      )}
    </>
  );
}
