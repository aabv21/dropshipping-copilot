import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { daysBetween } from '../../supabase/functions/_shared/days.ts';
import { dayOf, dayShort } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { simple } from '../import/table.ts';
import { Area } from '../ui/Area.tsx';
import { Losing } from '../ui/Losing.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { Select } from '../ui/Select.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { CheckForm } from './CheckForm.tsx';
import { type Compared, type Idea, type IdeaList, type IdeaPage, isAbroad, MOST_NAMES, namesIn, PAGES } from './ideas.ts';
import { IDEAS } from './links.ts';
import type { Check } from './useChecks.ts';
import { useWriteIdeas } from './useIdeas.ts';

/** The same number as the trigger of the table. */
const KEPT_LISTS = 26;
/** These pages change every week, or sooner. */
const OLD_DAYS = 7;

const sourceOf = (page: IdeaPage) => IDEAS.find(({ id }) => id === page);
const plural = (n: number) => (n === 1 ? 'one' as const : 'other' as const);

/** Free pages that show what is moving, for someone with nothing in mind, and the way to bring what was seen there. */
export function IdeaSources({ isFirst }: { isFirst: boolean }) {
  const { t } = useI18n();
  return (
    <section className={`card ${isFirst ? '' : 'c5'}`}>
      <h2>{t(isFirst ? 'ideas.none' : 'ideas.title')}</h2>
      <ul className="pairs three">
        {IDEAS.map(({ id, name, to }) => (
          <li key={id} className="said">
            <p>{t(`ideas.${id}`)}</p>
            <div className="actions"><OutLink to={to}>{name}</OutLink></div>
          </li>
        ))}
      </ul>
      <p>{t('ideas.list')}</p>
      <div className="actions"><Link className="btn" to="/radar?list=ideas&open=paste" preventScrollReset>{t('ideas.paste')}</Link></div>
      <p className="muted small">{t('ideas.free')}</p>
    </section>
  );
}

/** A name of a list, and the way to check it, or to what the person already has of it. */
function Name({ idea: { name, since }, page, check }: { idea: Idea; page: IdeaPage; check: Check | undefined }) {
  const { locale, t } = useI18n();
  const label = check === undefined ? 'ideas.check' : 'ideas.see';
  return (
    <li>
      <div className="row">
        <div>
          <p lang={isAbroad(page) ? 'en' : undefined}>{name}</p>
          {since !== null && <p className="muted small">{t('ideas.since', { day: dayShort(since, locale) })}</p>}
          {check?.dismissed && <p className="muted small">{t('ideas.dismissed')}</p>}
        </div>
        <Link className="btn" to={check === undefined ? `?${new URLSearchParams({ list: 'ideas', open: 'new', idea: name, page }).toString()}` : `/radar/${check.id}`}
          preventScrollReset={check === undefined} aria-label={t('guide.which', { do: t(label), step: name })}>{t(label)}</Link>
      </div>
    </li>
  );
}

function List({ compared: { page, day, before, ideas }, known, onDrop }: { compared: Compared; known: ReadonlyMap<string, Check>; onDrop: () => void }) {
  const { locale, t } = useI18n();
  const { drop } = useWriteIdeas();
  const { busy, error, run } = useTask<MessageKey>();
  const source = sourceOf(page);
  const name = source?.name ?? t('ideas.other');
  const age = daysBetween(day, dayOf(new Date()));
  const rows = (list: readonly Idea[]) => <ul className="list">{list.map((idea) => <Name key={idea.name} idea={idea} page={page} check={known.get(simple(idea.name))} />)}</ul>;
  const fresh = ideas.filter(({ since }) => since === null);
  const rest = ideas.filter(({ since }) => since !== null);
  const yours = ideas.filter((idea) => known.has(simple(idea.name))).length;
  const since = before === null ? '' : dayShort(before, locale);
  const news = before === null ? age > OLD_DAYS ? [] : [t('ideas.first')] : [fresh.length === 0 ? t('ideas.new.zero', { day: since }) : t(`ideas.new.${plural(fresh.length)}`, { n: fresh.length, day: since })];
  const said = [...news, ...(yours === 0 ? [] : [t(`ideas.yours.${plural(yours)}`, { n: yours })]), ...(age > OLD_DAYS ? [t('ideas.old', { n: age })] : [])].join(' ');
  return (
    <section className="card bleed">
      <div className="row"><h2>{name}</h2><p className="muted small">{t('ideas.of', { day: dayShort(day, locale) })}</p></div>
      <p>{said}</p>
      {fresh.length > 0 && rows(fresh)}
      {rest.length > 0 && <details><summary>{fresh.length === 0 ? t('ideas.all', { n: rest.length }) : t(`ideas.rest.${plural(rest.length)}`, { n: rest.length })}</summary>{rows(rest)}</details>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {source !== undefined && <OutLink to={source.to}>{t('ideas.open')}</OutLink>}
        <Link className="btn" to={`?list=ideas&open=paste&page=${page}`} preventScrollReset aria-label={t('guide.which', { do: t('ideas.again'), step: name })}>{t('ideas.again')}</Link>
        <Losing key={day} what={t('ideas.drop')} label={t('guide.which', { do: t('ideas.drop'), step: name })} yes={t('ideas.drop.yes')} busy={busy} onYes={() => {
          void run(async () => {
            const failure = await drop({ page, day });
            // Its button is gone with it, and the focus has to be somewhere.
            if (failure === null) onDrop();
            return failure;
          });
        }} />
      </div>
    </section>
  );
}

/** What the last list of each page has that the one before didn't. */
export function IdeaLists({ compared, checks }: { compared: readonly Compared[]; checks: readonly Check[] }) {
  const { t } = useI18n();
  const all = useRef<HTMLElement>(null);
  // NOTE: only the same name, here or abroad, counts as the same product. One said with other words is offered again, and checking it twice does no harm.
  const known = new Map(checks.flatMap((check) => [check.name, check.nameThere ?? check.name].map((name) => [simple(name), check] as const)));
  return (
    <section ref={all} className="lists c7" tabIndex={-1} aria-label={t('ideas.tab')}>
      {compared.length === 0 && <div className="card"><p>{t('ideas.empty')}</p></div>}
      {compared.map((one) => <List key={one.page} compared={one} known={known} onDrop={() => { all.current?.focus(); }} />)}
    </section>
  );
}

/** Where a list is pasted. With one of today for that page, it is there to add or correct. */
export function PasteSheet({ lists, page: asked, onDone, onClose }: { lists: readonly IdeaList[]; page: IdeaPage | undefined; onDone: () => void; onClose: () => void }) {
  const { t } = useI18n();
  const { paste } = useWriteIdeas();
  const [page, setPage] = useState(asked);
  /** What is written, and the list it began from, if any. */
  const [typed, setTyped] = useState<{ text: string; from: IdeaList | undefined }>();
  // That of when it was opened: after midnight, correcting a list would leave two.
  const [today] = useState(() => dayOf(new Date()));
  const saved = lists.find((list) => list.page === page && list.day === today);
  const text = typed?.text ?? saved?.names.join('\n') ?? '';
  const names = namesIn(text);
  const say = (n: number) => t(`ideas.names.${plural(n)}`, { n });

  const problem = () => {
    if (names.length === 0) return { field: 'names', text: t('ideas.missing') };
    if (names.length > MOST_NAMES) return { field: 'names', text: t('ideas.many', { n: names.length, most: MOST_NAMES }) };
    // Taken for granted, a list would be compared with those of another page.
    return page === undefined ? { field: 'page', text: t('ideas.page.missing') } : null;
  };
  return (
    <Sheet title={t('ideas.paste')} onClose={onClose}>
      <CheckForm problem={problem} save={() => paste({ page: page as IdeaPage, day: today, names }, saved !== undefined)} onDone={onDone} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('ideas.save')}</button>}>
        {(errorOf) => (
          <>
            <Select label={t('ideas.page')} name="page" value={page ?? ''} error={errorOf('page')} onChange={({ target }) => { setPage(target.value as IdeaPage); }}>
              {page === undefined && <option value="">{t('reason.pick')}</option>}
              {PAGES.map((one) => <option key={one} value={one}>{sourceOf(one)?.name ?? t('ideas.other')}</option>)}
            </Select>
            {saved !== undefined && <p>{typed === undefined || typed.from === saved ? t('ideas.today') : t('ideas.over', { names: say(saved.names.length) })}</p>}
            <Area label={t('ideas.names')} name="names" rows={8} autoComplete="off" value={text} error={errorOf('names')} hint={names.length === 0 ? null : say(names.length)} onChange={({ target }) => { setTyped({ text: target.value, from: typed === undefined ? saved : typed.from }); }} />
          </>
        )}
      </CheckForm>
      <p className="muted small">{t('ideas.kept', { n: KEPT_LISTS })}</p>
    </Sheet>
  );
}
