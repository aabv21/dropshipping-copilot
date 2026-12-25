import { type SyntheticEvent, useState } from 'react';
import { useNavigate } from 'react-router';

import { type Flag, review } from '../../supabase/functions/_shared/campaign/review.ts';
import { type Answers, FOLD, scenesFrom, TEXT_MAX, TITLE_MAX } from '../../supabase/functions/_shared/campaign/write.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { usePhoto } from '../market/usePhoto.ts';
import { Area } from '../ui/Area.tsx';
import { Copy } from '../ui/Copy.tsx';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { AdView } from './AdView.tsx';
import type { ShownAd } from './useCampaign.ts';
import { useLeaving } from './useLeaving.ts';

/** What to look at again before publishing it. It warns, and never stops anyone. */
function Review({ flags }: { flags: readonly Flag[] }) {
  const { t } = useI18n();
  return (
    <section className="card">
      <h2>{t(flags.length === 1 ? 'camp.review.one' : 'camp.review.other', { n: flags.length })}</h2>
      <ul className="list">
        {flags.map(({ words, at, why }) => (
          <li key={at} className="alert">
            <Icon name="edit" />
            <div>
              <h3>«<span lang="es">{words}</span>»</h3>
              <p>{t(`camp.review.${why}`)}</p>
              <p className="muted">{t(`camp.review.${why}.do`)}</p>
            </div>
          </li>
        ))}
      </ul>
      <p className="muted small">{t('camp.review.what')}</p>
    </section>
  );
}

/** A video to record with a phone: a ruler of seconds, and what to show and say in each scene. */
function Video({ answers }: { answers: Answers }) {
  const { t } = useI18n();
  const all = scenesFrom(answers);
  const total = all.reduce((sum, { seconds }) => sum + seconds, 0);
  const scenes = all.map((scene, index) => {
    const from = all.slice(0, index).reduce((sum, { seconds }) => sum + seconds, 0);
    return { ...scene, n: index + 1, at: t('camp.video.at', { from, to: from + scene.seconds }), name: t(`camp.scene.${scene.show}`), what: t(`camp.scene.${scene.show}.what`) };
  });
  const [show, say] = [t('camp.video.show'), t('camp.video.say')];
  const text = scenes.map((scene) => [`${String(scene.n)}. ${scene.name} (${scene.at})`, `${show} ${scene.what}`, ...(scene.say === '' ? [] : [`${say} ${scene.say}`])].join('\n')).join('\n\n');
  return (
    <section className="card">
      <h2>{t('camp.video', { n: total })}</h2>
      <div className="scenes">
        <div className="tape" aria-hidden="true">{scenes.map(({ n, seconds }) => <span key={n} style={{ flex: `${String(seconds)} 0 0` }}><b>{n}</b></span>)}</div>
        <div className="marks" style={{ backgroundSize: `${String(100 / total)}% 100%` }} />
        <p className="muted small">{t('camp.video.mark')}</p>
      </div>
      <ol className="list">
        {scenes.map((scene) => (
          <li key={scene.n} className="scene">
            <span className="num muted">{scene.at}</span>
            <div className="said">
              <h3>{scene.n}. {scene.name}</h3>
              <p><span className="muted">{show}</span> {scene.what}</p>
              {scene.say !== '' && <p><span className="muted">{say}</span> <span lang="es">{scene.say}</span></p>}
            </div>
          </li>
        ))}
      </ol>
      <div className="aside said">
        <p><strong>{t('camp.real')}</strong></p>
        <p>{t('camp.real.what')}</p>
        <p><strong>{t('camp.photos')}</strong> {t('camp.photos.what')}</p>
      </div>
      <div className="actions"><Copy text={text}>{t('camp.video.copy')}</Copy></div>
    </section>
  );
}

/** One of the ads, to change its words and to record its video. */
export function AdEditor({ ad, answers, productId, saveAds }: { ad: ShownAd; answers: Answers; productId: string; saveAds: (ads: readonly ShownAd[]) => Promise<MessageKey | null> }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { data: photo = null } = usePhoto(productId);
  const [typed, setTyped] = useState<{ text?: string; title?: string }>({});
  const [wrong, setWrong] = useState<'text' | 'title' | null>(null);
  const { text, title } = { ...ad, ...typed };
  const said = { text: text.trim(), title: title.replace(/\s+/g, ' ').trim() };
  const isOwn = said.text === ad.own.text && said.title === ad.own.title;
  const missing = said.text === '' ? 'text' : said.title === '' ? 'title' : null;
  const { busy, error } = useLeaving(missing === null && (said.text !== ad.text || said.title !== ad.title),
    () => saveAds([{ ...ad, ...said, written_by: isOwn ? 'app' : 'person', proposed: ad.own.proposed }]));
  const change = (part: typeof typed) => {
    setTyped({ ...typed, ...part });
    setWrong(null);
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    setWrong(missing);
    // Leaving is what saves it.
    if (missing === null) void navigate(`/radar/${productId}/ads?step=2`);
    else (event.currentTarget.elements.namedItem(missing) as HTMLElement).focus();
  };
  const flags = review(`${said.title}\n${said.text}`);
  return (
    <>
      <form className="card bleed c5 form" noValidate onSubmit={submit}>
        <Area label={t('camp.text')} name="text" lang="es" rows={6} maxLength={TEXT_MAX} value={text} error={wrong === 'text' ? t('camp.text.missing') : null} hint={t('camp.text.count', { n: said.text.length, fold: FOLD })} onChange={({ target }) => { change({ text: target.value }); }} />
        <Field label={t('camp.title')} name="title" lang="es" maxLength={TITLE_MAX} autoComplete="off" value={title} error={wrong === 'title' ? t('camp.title.missing') : null} onChange={({ target }) => { change({ title: target.value }); }} />
        {/* On the page from the start, so that it is read out only when how many there are changes. */}
        <p className="tag" role="status">{flags.length > 0 && <><Icon name="edit" />{t(flags.length === 1 ? 'camp.review.one' : 'camp.review.other', { n: flags.length })}</>}</p>
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions">
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          {!isOwn && <button type="button" className="btn quiet" onClick={() => { change({ text: ad.own.text, title: ad.own.title }); }}>{t('camp.own')}</button>}
        </div>
        <h2>{t('camp.look')}</h2>
        <AdView {...said} channel={answers.channel} photo={photo} />
      </form>
      <div className="lists c7">
        {flags.length > 0 && <Review flags={flags} />}
        <Video answers={answers} />
      </div>
    </>
  );
}
