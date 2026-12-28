import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { ENOUGH_DELIVERED, lacksAds, leastKept, stillToClose, WAIT_DAYS } from '../../supabase/functions/_shared/outcome.ts';
import { dayName, dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { address } from '../ledger/place.ts';
import { LessonOfTest, Repeated } from '../lessons/LessonOffer.tsx';
import { Ask, CheckForm } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import { useProfile } from '../profile/useProfile.ts';
import { Area } from '../ui/Area.tsx';
import { Field } from '../ui/Field.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { LimitBar, type Part, Ruler } from '../ui/Ruler.tsx';
import { useTask } from '../ui/useTask.ts';
import { Question } from './Question.tsx';
import { SpendForm } from './SpendForm.tsx';
import type { Tested } from './useTested.ts';
import { useWriteTest } from './useTests.ts';
import { sayCosts, sayOrders, sayUnwritten } from './words.ts';

/** The ads were never off, or were turned on again: the test goes on. */
function Undo({ tested: { test }, onMoved }: { tested: Tested; onMoved: () => void }) {
  const { t } = useI18n();
  const { change } = useWriteTest();
  const { busy, error, run } = useTask<MessageKey>();
  return (
    <>
      <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => {
        void run(async () => {
          const failure = await change(test.id, { stopped_on: null, reason: null, reason_note: null, own_budget: null });
          if (failure === null) onMoved();
          return failure;
        });
      }}>{t('test.undo')}</button>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}

/** Every order of the test, and where it is. */
function Orders({ figures: { placed, arrived, back, onRoad }, children }: { figures: Tested['figures']; children?: ReactNode }) {
  const { t } = useI18n();
  if (placed === 0) return null;
  const waits = children !== undefined;
  const boxes = (n: number, kind: 'in' | 'back' | 'road') => Array.from({ length: n }, (_box, index) => <i key={`${kind}${String(index)}`} className={kind}>{kind === 'in' && <Icon name="check" />}</i>);
  return (
    <section className={`card ${waits ? 'c7' : 'c5'}`}>
      <h2>{t(placed === 1 ? 'test.where.one' : waits ? 'test.where' : 'test.where.end', { n: placed })}</h2>
      <div className="parcels" aria-hidden="true">{boxes(arrived, 'in')}{boxes(back, 'back')}{boxes(onRoad, 'road')}</div>
      <dl className="legend">
        <div><dt>{t('orders.done.delivered')}</dt><dd className="num">{arrived}</dd></div>
        <div><dt>{t('orders.done.returned')}</dt><dd className="num">{back}</dd></div>
        <div><dt>{t('orders.shipped')}</dt><dd className="num">{onRoad}</dd></div>
      </dl>
      {children}
    </section>
  );
}

/** Stopped, with too many orders still on their way: any of them may come back. */
export function Waiting({ tested, canUndo, moved, onMoved }: { tested: Tested; canUndo: boolean; moved: boolean; onMoved: () => void }) {
  const { locale, t } = useI18n();
  const { test, figures } = tested;
  const tells = useProfile().data?.notify_done === true;
  const left = stillToClose(figures);
  const { placed, arrived, back } = figures;
  return (
    <>
      <Question title={t('test.went')} icon="truck" word={t('test.waiting')} moved={moved}>
        <p>{t(left === 1 ? 'test.waiting.one' : 'test.waiting.other', { n: left })}</p>
        <div className="actions">
          <Link className="btn primary" to={address('/ledger/orders')}>{t('test.orders.see')}</Link>
          {canUndo && <Undo tested={tested} onMoved={onMoved} />}
        </div>
      </Question>
      <Orders figures={figures}>
        <p className="muted small">{t('test.when', { n: arrived + back + left, total: placed, day: dayName(moveDay(test.stopped_on ?? '', WAIT_DAYS), locale) })}{tells && ` ${t('test.tell')}`}</p>
      </Orders>
    </>
  );
}

/** Costs that seem to be missing. They may have been cheaper, so nothing is added: it says how much it would change. */
function Short({ figures }: { figures: Tested['figures'] }) {
  const i18n = useI18n();
  const { t } = i18n;
  if (figures.short.size === 0) return null;
  const least = leastKept(figures);
  return (
    <p>
      {t('test.short', { less: pesos(figures.kept - least, i18n), parts: sayCosts([...figures.short.keys()], i18n) })} {t(least < 0 ? 'test.short.lost' : 'test.short.left', { amount: pesos(Math.abs(least), i18n) })}{' '}
      <Link to={address('/ledger', { open: 'new' })}>{t('stop.write')}</Link>
    </p>
  );
}

/** Money of its own for a product that won, apart from the money for tests. The app proposes; the person decides. */
function OwnMoney({ tested: { test, figures, ownSpent } }: { tested: Tested }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { change } = useWriteTest();
  const { busy, error, run } = useTask<MessageKey>();
  const [typed, setTyped] = useState<string | null>(null);
  const [moved, setMoved] = useState(false);
  const offer = Math.max(1_000, Math.floor(leastKept(figures) / 1_000) * 1_000);
  const minor = parseAmount(typed ?? '', 'COP', locale) ?? 0;
  const give = async (own_budget: number | null) => {
    const failure = await change(test.id, { own_budget });
    if (failure === null) {
      setTyped(null);
      setMoved(true);
    }
    return failure;
  };
  const ask = (from: number) => { setTyped(digits(pesos(from, i18n))); };
  const own = test.own_budget;
  return (
    <div className="said">
      <h3>{t('own.title')}</h3>
      {typed !== null ? (
        <CheckForm problem={() => (minor === 0 ? { field: 'own', text: amountProblem(typed, 'COP', i18n) } : null)} save={() => give(minor)} onDone={() => undefined} buttons={(saving) => (
          <>
            <button type="submit" className="btn primary" aria-disabled={saving}>{t('own.save')}</button>
            <button type="button" className="btn quiet" onClick={() => { setTyped(null); setMoved(true); }}>{t('guide.leave')}</button>
          </>
        )}>
          {(errorOf) => <Field label={t('own.how')} name="own" inputMode="decimal" autoComplete="off" autoFocus value={typed} error={errorOf('own')} onChange={({ target }) => { setTyped(target.value); }} />}
        </CheckForm>
      ) : (
        <>
          <p ref={moved ? focusHere : undefined} tabIndex={-1}>{own === null ? t(figures.short.size === 0 ? 'own.offer' : 'own.offer.short', { amount: pesos(offer, i18n) }) : t('own.has', { amount: pesos(own, i18n) })}</p>
          {own !== null && <LimitBar value={ownSpent} limit={own} label={pesos(own, i18n)} />}
          {own !== null && <p>{t('own.spent', { spent: pesos(ownSpent, i18n) })}</p>}
          {error !== null && <p className="neg" role="alert">{t(error)}</p>}
          <div className="actions">
            {own === null ? (
              <>
                <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { void run(() => give(offer)); }}>{t('own.use')}</button>
                <button type="button" className="btn quiet" onClick={() => { ask(offer); }}>{t('own.other')}</button>
              </>
            ) : (
              <>
                <button type="button" className="btn" onClick={() => { ask(own); }}>{t('own.change')}</button>
                <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { void run(() => give(null)); }}>{t('own.remove')}</button>
              </>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const PARTS = ['product', 'shipping', 'fees', 'ads', 'other'] as const;

/** Where the money went, and which costs nobody wrote down. */
function Money({ figures: { parts, kept, supposed, missing, unwritten } }: { figures: Tested['figures'] }) {
  const i18n = useI18n();
  const { t } = i18n;
  const shown: Part[] = PARTS.map((kind) => ({ kind, label: t(`part.${kind}`), minor: parts[kind] })).filter(({ minor }) => minor > 0);
  return (
    <>
      <Ruler parts={[...shown, { kind: 'kept', label: t(kept < 0 ? 'ledger.lost' : 'ledger.kept'), minor: kept }]} />
      {supposed.length > 0 && <p className="muted small">{t('test.supposed', { parts: sayCosts(supposed, i18n) })}</p>}
      {missing.length > 0 && <p className="muted small">{t('test.missing', { parts: sayCosts(missing, i18n) })}</p>}
      {unwritten.length > 0 && <p className="muted small">{sayUnwritten(unwritten, i18n)}</p>}
    </>
  );
}

function Judged({ tested, won, moved, children }: { tested: Tested; won: boolean; moved: boolean; children: ReactNode }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { test, figures } = tested;
  const { kept, arrived, placed, spent } = figures;
  const limit = { limit: pesos(test.loss_limit, i18n) };
  return (
    <section className="card bleed">
      <div className="pairs">
        <div className="said">
          <h2 ref={moved ? focusHere : undefined} tabIndex={-1}>{t(won ? 'won.title' : 'lost.title')}</h2>
          <p className={`hero num ${won ? '' : 'neg'}`}>{pesos(Math.abs(kept), i18n)}</p>
          <p><span className={`chip ${won ? 'pos' : 'neg'}`}><Icon name={won ? 'check' : 'cross'} />{t(won ? 'result.won' : 'result.lost')}</span> {placed > 0 && t(arrived === 1 ? 'result.with.one' : 'result.with.other', { n: arrived, total: placed })}</p>
          <Short figures={figures} />
        </div>
        {won ? <OwnMoney tested={tested} /> : (
          <div className="said">
            <p>{t(-kept <= test.loss_limit ? 'lost.within' : 'lost.over', limit)}</p>
            <p>{placed === 0 ? t('lost.none', { ads: pesos(spent, i18n) }) : t('lost.ads', { ads: pesos(spent, i18n), orders: sayOrders(placed, i18n) })}</p>
          </div>
        )}
      </div>
      <Money figures={figures} />
      {children}
    </section>
  );
}

/** Why it can't be said, and what to do about it. */
function Unsure({ tested, canRepeat, moved, onMoved, children }: { tested: Tested; canRepeat: boolean; moved: boolean; onMoved: () => void; children: ReactNode }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { test, figures } = tested;
  const { kept, arrived, placed, spent, missing, unwritten } = figures;
  const check = `/radar/${test.product_id}/check`;
  const lacks = missing.length > 0;
  const isEmpty = placed === 0 && spent === 0;
  const asksAds = !lacks && !isEmpty && lacksAds(test, figures);
  // Its own sentence already says it.
  const mayHaveLost = kept > 0 && leastKept(figures) <= 0;
  const why = lacks ? t('unsure.costs', { parts: sayCosts(missing, i18n) })
    : isEmpty ? t('unsure.nothing') : asksAds ? `${sayUnwritten(unwritten, i18n)} ${t('unsure.ads')}` : mayHaveLost ? null
      : kept > 0 ? t('unsure.luck', { kept: pesos(kept, i18n), arrived: t(arrived === 1 ? 'unsure.arrived.one' : 'unsure.arrived.other', { n: arrived }), n: ENOUGH_DELIVERED })
        : kept === 0 ? t('unsure.even') : t('unsure.little', { lost: pesos(-kept, i18n) });
  return (
    <Question title={t('test.went')} icon="ask" word={t('result.inconclusive')} moved={moved}>
      {why !== null && <p>{why}</p>}
      <Short figures={figures} />
      {asksAds && <SpendForm tested={tested} onMoved={onMoved} onSaved={onMoved} />}
      <div className="actions">
        {lacks && <Link className="btn primary" to={`${check}?open=numbers`}>{t('money.fill')}</Link>}
        {canRepeat && <Link className={`btn ${lacks || asksAds ? '' : 'primary'}`} to={`${check}?open=start`}>{t('test.again')}</Link>}
        <Link className="btn quiet" to="/radar">{t('test.leave')}</Link>
      </div>
      {children}
    </Question>
  );
}

/** The same ones the table accepts. */
const REASONS = [
  ['product', 'reason.product'], ['price', 'reason.price'], ['ad', 'reason.ad'], ['audience', 'reason.audience'], ['delivery', 'reason.delivery'], ['supplier', 'reason.supplier'], ['unsure', 'reason.unsure'],
] as const;
type Reason = (typeof REASONS)[number][0];
const SAID: ReadonlyMap<string | null, MessageKey> = new Map(REASONS);

/** What the person thinks explains the result. Kept with the test. */
function Why({ tested: { test, result, ads, figures: { untold } }, title }: { tested: Tested; title: MessageKey }) {
  const { t } = useI18n();
  const { change } = useWriteTest();
  // Only what the person changed: the page may open on an old copy, and what was already answered arrive a moment later.
  const [picked, setPicked] = useState<Reason>();
  const [typedNote, setNote] = useState<string>();
  const [changing, setChanging] = useState(false);
  const reason = picked ?? (test.reason as Reason | null);
  const note = typedNote ?? test.reason_note ?? '';
  const asks = test.reason === null || changing;
  const [moved, setMoved] = useState(false);
  const typed = note.trim();
  return (
    <section className="card c7">
      <h2>{t(title)}</h2>
      {asks ? (
        <>
          <p className="muted">{t('reason.kept')}</p>
          <CheckForm problem={() => (reason === null ? { text: t('dismiss.missing') } : null)} save={() => change(test.id, { reason, reason_note: typed === '' ? null : typed })}
            onDone={() => { setChanging(false); setMoved(true); }} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
            {() => (
              <>
                <Ask question={t('reason.pick')} options={REASONS} chosen={reason ?? undefined} onPick={setPicked} />
                <Area label={t('reason.note')} rows={2} maxLength={500} value={note} onChange={({ target }) => { setNote(target.value); }} />
              </>
            )}
          </CheckForm>
        </>
      ) : (
        <>
          <p className="long" ref={moved ? focusHere : undefined} tabIndex={-1}>{t('reason.said', { reason: t(SAID.get(test.reason) ?? 'reason.unsure') })} {test.reason_note}</p>
          <div className="actions"><button type="button" className="btn quiet" onClick={() => { setChanging(true); }}>{t('reason.change')}</button></div>
          {moved && result?.outcome === 'lost' && <LessonOfTest result={result} ads={ads} untold={untold.length} />}
        </>
      )}
    </section>
  );
}

const ASKS = { won: 'reason.won', lost: 'reason.lost', inconclusive: 'reason.what' } as const;

/** How a finished test went, why, and what to do now. */
export function Finished({ tested, all, outcome, canUndo, canRepeat, moved, onMoved }: { tested: Tested; all: readonly Tested[]; outcome: keyof typeof ASKS; canUndo: boolean; canRepeat: boolean; moved: boolean; onMoved: () => void }) {
  // Days later, one that ended isn't a slip any more.
  const undo = canUndo && tested.test.stopped_on === dayOf(new Date()) && <div className="actions"><Undo tested={tested} onMoved={onMoved} /></div>;
  return (
    <>
      {outcome === 'inconclusive' ? <Unsure tested={tested} canRepeat={canRepeat} moved={moved} onMoved={onMoved}>{undo}</Unsure> : <Judged tested={tested} won={outcome === 'won'} moved={moved}>{undo}</Judged>}
      <Why tested={tested} title={ASKS[outcome]} />
      <Orders figures={tested.figures} />
      <Repeated tested={tested} all={all} />
    </>
  );
}
