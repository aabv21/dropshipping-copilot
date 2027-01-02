import { type ReactNode, useRef } from 'react';
import { Link } from 'react-router';

import { type Guide, guideFrom, promotionsFrom } from '../../supabase/functions/_shared/campaign/guide.ts';
import type { Answers } from '../../supabase/functions/_shared/campaign/write.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { ADS_PAGES } from '../market/links.ts';
import type { Check } from '../market/useChecks.ts';
import { pesos } from '../market/words.ts';
import { Copy } from '../ui/Copy.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { AdNotes } from './AdNotes.tsx';
import type { ShownAd } from './useCampaign.ts';

/** One thing to put there. What is written can be copied; what is picked from a list is only said. */
function Put({ what, copy, of, children }: { what: MessageKey; copy?: string | undefined; /** Which ad it is of. */ of?: number; children?: ReactNode }) {
  const { t } = useI18n();
  const said = useRef<HTMLElement>(null);
  return (
    <div>
      <dt>{t(what)}</dt>
      <dd>
        <span ref={said} lang={children === undefined ? 'es' : undefined}>{children ?? copy}</span>
        {copy !== undefined && <Copy text={copy} label={t('camp.copy', { what: `${t(what)}${of === undefined ? '' : ` ${String(of)}`}` })} onRefused={() => { if (said.current !== null) getSelection()?.selectAllChildren(said.current); }} />}
      </dd>
    </div>
  );
}

interface Shown { guide: Guide; used: readonly ShownAd[]; price: number | null }
/** `last` are the steps that both places share, and `foot` what goes after them. */
interface Place extends Shown { last: ReactNode; foot: ReactNode }
/** Each ad behind its name, the first one open. */
function Ads({ guide, used, price, children }: Shown & { children: (ad: Guide['ads'][number]) => ReactNode }) {
  const { t } = useI18n();
  return (
    <div>
      {guide.ads.map((ad, index) => (
        <details key={ad.number} open={index === 0}>
          <summary>{ad.number}. {t(`camp.angle.${used[index]?.angle ?? 'problem'}`)}</summary>
          <AdNotes ad={ad} price={price} />
          <dl className="copies">{children(ad)}</dl>
        </details>
      ))}
    </div>
  );
}

const ADS = { 1: 'camp.do.ads.one', 2: 'camp.do.ads.two', 3: 'camp.do.ads.three' } as const;

/** What to put in each part of Meta, in the order it asks for it. */
function InMeta({ guide, used, price, last, foot }: Place) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  return (
    <>
      <section className="card bleed c6">
        <ol className="steps">
          <li><h2>{t('camp.do.open')}</h2><div className="actions"><OutLink to={ADS_PAGES.meta}>{t('camp.do.open.go')}</OutLink></div></li>
          <li>
            <h2>{t('camp.do.goal')}</h2>
            <dl className="copies">
              <Put what="camp.put.goal">{t(`camp.meta.${guide.goal}`)}</Put>
              <Put what={guide.goal === 'chats' ? 'camp.put.chat' : 'camp.put.place'}>{t(`camp.meta.${guide.goal}.where`)}</Put>
              <Put what="camp.put.campaign" copy={guide.campaign} />
            </dl>
            {guide.goal === 'sales' && <p className="muted small">{t('camp.do.pixel')}</p>}
          </li>
          <li>
            <h2>{t('camp.do.budget')}</h2>
            <dl className="copies">
              {/* Copied with no dots: Meta in English would read them as the ones before the cents. */}
              <Put what="camp.put.total" copy={String(guide.total)}>{pesos(guide.total, i18n)}</Put>
              <Put what="camp.put.starts">{dayName(guide.starts, locale)}</Put>
              <Put what="camp.put.ends">{dayName(guide.ends, locale)}</Put>
            </dl>
            <p className="muted small">{t('camp.do.total')}</p>
            <p className="muted small">{t('camp.do.pesos')}</p>
          </li>
          <li>
            <h2>{t('camp.do.who')}</h2>
            <dl className="copies"><Put what="camp.put.country">Colombia</Put><Put what="camp.put.age">{t('camp.meta.age')}</Put></dl>
            <p className="muted small">{t('camp.do.who.what')}</p>
          </li>
        </ol>
      </section>
      <section className="card c6">
        <ol className="steps" start={5} style={{ counterReset: 's 4' }}>
          <li>
            <h2>{t(ADS[used.length as keyof typeof ADS])}</h2>
            <p>{t(used.length === 1 ? 'camp.do.video.one' : 'camp.do.video')}</p>
            <Ads guide={guide} used={used} price={price}>
              {(ad) => (
                <>
                  <Put what="camp.put.name" of={ad.number} copy={ad.name} />
                  <Put what="camp.put.text" of={ad.number} copy={ad.text} />
                  <Put what="camp.put.title" of={ad.number} copy={ad.title} />
                  {ad.first === null ? <Put what="camp.put.link">{t('camp.put.link.what')}</Put> : <Put what="camp.put.first" of={ad.number} copy={ad.first} />}
                </>
              )}
            </Ads>
            <p className="muted small">{t(guide.goal === 'chats' ? 'camp.do.number' : 'camp.do.number.shop')}</p>
          </li>
          {last}
        </ol>
        {foot}
      </section>
    </>
  );
}

/** The same in TikTok, from its phone app. Its page for ads asks for more than 20 dollars a day and, for WhatsApp, for a number connected to a paid service, so the guide isn't for it. */
function InTikTok({ guide, used, price, last, foot }: Place) {
  const i18n = useI18n();
  const { t } = i18n;
  const { each, days, daily } = promotionsFrom(guide);
  const isOne = used.length === 1;
  return (
    <>
      <section className="card bleed c6">
        <ol className="steps">
          <li>
            <h2>{t(isOne ? 'camp.tiktok.post.one' : 'camp.tiktok.post')}</h2>
            {!isOne && <p>{t('camp.tiktok.post.what')}</p>}
            <Ads guide={guide} used={used} price={price}>
              {(ad) => <><Put what="camp.tiktok.title" of={ad.number} copy={ad.title} /><Put what="camp.tiktok.text" of={ad.number} copy={ad.text} /></>}
            </Ads>
            <p className="muted small">{t('camp.tiktok.sound')}</p>
          </li>
          <li><h2>{t('camp.tiktok.promote')}</h2>{!isOne && <p>{t('camp.tiktok.promote.each')}</p>}<p className="muted small">{t('camp.tiktok.promote.who')}</p></li>
          <li>
            <h2>{t('camp.do.goal')}</h2>
            <dl className="copies">
              <Put what="camp.put.goal">{t(`camp.tiktok.${guide.goal}`)}</Put>
              {guide.goal === 'chats' ? <Put what="camp.put.chat">{t('camp.tiktok.chats.where')}</Put> : <Put what="camp.put.link">{t('camp.put.link.what')}</Put>}
            </dl>
            {guide.goal === 'chats' && <p className="muted small">{t('camp.tiktok.chats.missing')}</p>}
          </li>
        </ol>
      </section>
      <section className="card c6">
        <ol className="steps" start={4} style={{ counterReset: 's 3' }}>
          <li>
            <h2>{t('camp.do.who')}</h2>
            <p>{t('camp.tiktok.custom')}</p>
            <dl className="copies"><Put what="camp.put.country">Colombia</Put><Put what="camp.put.age">{t('camp.tiktok.age')}</Put></dl>
            <p className="muted small">{t('camp.do.who.what')}</p>
          </li>
          <li>
            <h2>{t('camp.tiktok.budget')}</h2>
            <dl className="copies">
              <Put what={isOne ? 'camp.put.total' : 'camp.tiktok.each'} copy={String(each)}>{pesos(each, i18n)}</Put>
              {days > 1 && <Put what="camp.tiktok.daily" copy={String(daily)}>{pesos(daily, i18n)}</Put>}
              <Put what="camp.tiktok.days">{t(days === 1 ? 'camp.tiktok.days.one' : 'camp.tiktok.days.other', { n: days })}</Put>
            </dl>
            <p>{t(isOne ? 'camp.tiktok.most.one' : 'camp.tiktok.most', { n: used.length, limit: pesos(guide.total, i18n) })}</p>
            <p className="muted small">{t('camp.tiktok.left')}</p>
            <p className="muted small">{t('camp.tiktok.pesos')}</p>
          </li>
          {last}
        </ol>
        {foot}
      </section>
    </>
  );
}

/** What to put where the ads are published, which the person chooses. The app publishes nothing: the person does, and then says so. */
export function PublishStep({ check: { id, name, costs: { price } }, answers, ads, limit, daily, tests, isTikTok }: { check: Check; answers: Answers; ads: readonly ShownAd[]; limit: number; daily: number; tests: number; isTikTok: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const used = ads.filter((ad) => ad.used);
  const guide = guideFrom({ product: { name, price }, answers, ads: used, limit, daily, tests, starts: dayOf(new Date()) });
  const Place = isTikTok ? InTikTok : InMeta;
  const last = (
    <>
      {guide.reply !== null && <li><h2>{t('camp.do.reply')}</h2><dl className="copies"><Put what="camp.put.reply" copy={guide.reply} /></dl>{isTikTok && used.length > 1 && <p className="muted small">{t('camp.tiktok.ask')}</p>}</li>}
      <li>
        <h2>{t('camp.do.tell')}</h2>
        <p>{t(isTikTok ? 'camp.tiktok.tell' : 'camp.do.tell.what')}</p>
        {isTikTok && <p className="muted small">{t('camp.tiktok.panel')}</p>}
        <div className="actions"><Link className="btn primary" to={`?step=4${isTikTok ? '&on=tiktok' : ''}&open=start`} preventScrollReset>{t('camp.published')}</Link></div>
      </li>
    </>
  );
  return (
    <>
      <nav className="tabs" aria-label={t('camp.where')}>
        <Link to="?step=4" replace preventScrollReset aria-current={isTikTok ? undefined : 'page'}>{t('camp.in.meta')}</Link>
        <Link to="?step=4&on=tiktok" replace preventScrollReset aria-current={isTikTok ? 'page' : undefined}>{t('camp.in.tiktok')}</Link>
      </nav>
      <Place guide={guide} used={used} price={price} last={last} foot={(
        <>
          <p className="muted small">{t(isTikTok ? 'camp.tiktok.names' : 'camp.do.names')}</p>
          <div className="actions"><Link className="btn quiet" to={`/radar/${id}/ads?step=2`}>{t('camp.do.change')}</Link></div>
        </>
      )} />
    </>
  );
}
