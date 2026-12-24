import { type ReactNode, useState } from 'react';
import { Link, useNavigate } from 'react-router';

import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { address } from '../ledger/place.ts';
import { useWriteEntry } from '../ledger/useEntries.ts';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { ADS_PAGES } from '../market/links.ts';
import { pesos } from '../market/words.ts';
import { Field } from '../ui/Field.tsx';
import { Icon } from '../ui/Icon.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { LimitBar } from '../ui/Ruler.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { Days } from './Days.tsx';
import { Question } from './Question.tsx';
import type { Tested } from './useTested.ts';
import { useWriteTest } from './useTests.ts';
import { sayOrders } from './words.ts';

/** What was spent on ads, written once: it goes to the accounts, and the test reads it from there. */
function SpendForm({ tested: { test, figures }, focus }: { tested: Tested; focus: boolean }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const today = dayOf(new Date());
  // Another one after each save. Until then the same, so trying again can't write it twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState('');
  /** Null while it is today. */
  const [day, setDay] = useState<string | null>(null);
  const [noted, setNoted] = useState<number | null>(null);
  const amount = parseAmount(text, 'COP', locale) ?? 0;
  const already = figures.days.get(today)?.spent ?? 0;
  const when = day ?? today;

  const problem = (): Problem => {
    if (amount === 0) return { field: 'amount', text: amountProblem(text, 'COP', i18n) };
    return when < test.started_on || when > today ? { field: 'day', text: t('order.day.wrong', { day: dayName(test.started_on, locale) }) } : null;
  };
  return (
    <CheckForm problem={problem} save={() => write({ p_id: id, p_type: 'ad_spend', p_day: when, p_amount: amount, p_currency: 'COP', p_product: test.product_id })}
      onDone={() => {
        setNoted(amount);
        setText('');
        setDay(null);
        setId(crypto.randomUUID());
      }}
      buttons={(busy) => (
        <>
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          {day === null && <button type="button" className="btn quiet" onClick={() => { setDay(today); }}>{t('test.day.other')}</button>}
          <Link className="btn quiet" to="?open=stop">{t('test.stop')}</Link>
        </>
      )}>
      {(errorOf) => (
        <>
          <Field label={t(day !== null ? 'test.day' : already > 0 ? 'test.today.more' : 'test.today')} className="big" name="amount" inputMode="decimal" autoComplete="off" autoFocus={focus}
            hint={day === null && already > 0 ? t('test.today.noted', { amount: pesos(already, i18n) }) : null} value={text} error={errorOf('amount')}
            onChange={({ target }) => { setText(target.value); setNoted(null); }} />
          {day !== null && <Field label={t('form.day')} name="day" type="date" min={test.started_on} max={today} value={day} error={errorOf('day')} onChange={({ target }) => { setDay(target.value); }} />}
          <div role="status">{noted !== null && <p>{t('test.noted', { amount: pesos(noted, i18n) })}</p>}</div>
        </>
      )}
    </CheckForm>
  );
}

/** How each state is drawn, here and in the lists. */
export const LOOK = {
  good: { icon: 'check', tone: 'pos' }, early: { icon: 'clock', tone: '' }, bad: { icon: 'cross', tone: 'neg' }, unknown: { icon: 'ask', tone: '' }, limit: { icon: 'clock', tone: '' },
} as const;

/** How the test goes, and what to do about it today. */
function HowItGoes({ tested, health, moved }: { tested: Tested; health: Exclude<keyof typeof LOOK, 'limit'>; moved: boolean }) {
  const i18n = useI18n();
  const { t } = i18n;
  const [goesOn, setGoesOn] = useState(false);
  const { test, figures: { spent, placed, adsPerOrder }, most } = tested;
  const said = { spent: pesos(spent, i18n), orders: sayOrders(placed, i18n), cost: pesos(Math.round(adsPerOrder ?? 0), i18n), most: pesos(most ?? 0, i18n) };
  const why: MessageKey = health === 'unknown' ? 'test.unknown.why' : health === 'good' ? 'test.good.why' : placed > 0 ? `test.${health}.some` : health === 'early' && spent === 0 ? 'test.early.none' : `test.${health}.zero`;
  return (
    <Question title={t('test.how')} icon={LOOK[health].icon} tone={LOOK[health].tone} word={t(`test.${health}`)} moved={moved}>
      <p>{t(why, said)}</p>
      {health === 'unknown' && <div className="actions"><Link className="btn" to={`/radar/${test.product_id}/check?open=numbers`}>{t('money.fill')}</Link></div>}
      {health === 'bad' && <p>{t('test.bad.save', { left: pesos(test.loss_limit - spent, i18n) })}</p>}
      {health === 'bad' && !goesOn ? (
        <div className="actions">
          <Link className="btn primary" to="?open=stop">{t('test.stop')}</Link>
          <button type="button" className="btn quiet" onClick={() => { setGoesOn(true); }}>{t('test.go.on')}</button>
        </div>
      ) : <SpendForm tested={tested} focus={goesOn} />}
    </Question>
  );
}

/** What is spent of the limit, and each day of the test. */
function Spent({ tested: { test, figures: { spent, placed, adsPerOrder, days } }, title, children }: { tested: Tested; title: string; children?: ReactNode }) {
  const i18n = useI18n();
  const { t } = i18n;
  const left = test.loss_limit - spent;
  const more = Math.floor(left / test.daily);
  return (
    <section className={`card ${children === undefined ? 'c5' : 'c7'}`}>
      <h2>{title}</h2>
      <p className="figure num">{pesos(spent, i18n)}</p>
      <LimitBar value={spent} limit={test.loss_limit} label={t('test.limit', { amount: pesos(test.loss_limit, i18n) })} />
      {left > 0 ? <p>{t(more === 0 ? 'test.left' : more === 1 ? 'test.left.one' : 'test.left.other', { left: pesos(left, i18n), n: more })}</p>
        : <p>{adsPerOrder === null ? t('stop.none') : t('stop.each', { orders: sayOrders(placed, i18n), cost: pesos(Math.round(adsPerOrder), i18n) })}</p>}
      <h3>{t('test.days')}</h3>
      <Days from={test.started_on} days={days} />
      {children}
    </section>
  );
}

/** The app can't turn ads off: it says where, and waits for the person to say that it is done. */
function StopSteps({ tested: { test, figures }, isLimit, moved, onMoved }: { tested: Tested; isLimit: boolean; moved: boolean; onMoved: () => void }) {
  const { t } = useI18n();
  const { change } = useWriteTest();
  const { busy, error, run } = useTask<MessageKey>();
  const today = dayOf(new Date());
  const stop = () => run(async () => {
    const failure = await change(test.id, { stopped_on: today });
    if (failure === null) onMoved();
    return failure;
  });
  return (
    <Question title={t(isLimit ? 'stop.limit' : 'test.stop')} icon="clock" word={t('stop.now')} moved={moved} wide="c7">
      <ol className="steps">
        <li>
          <h3>{t('stop.where')}</h3>
          <div className="actions"><OutLink to={ADS_PAGES.meta}>{t('stop.meta')}</OutLink><OutLink to={ADS_PAGES.tiktok}>{t('stop.tiktok')}</OutLink></div>
        </li>
        <li>
          <h3>{t('stop.tell')}</h3>
          {(figures.days.get(today)?.spent ?? 0) === 0 && <p className="muted">{t('stop.today')}</p>}
          {error !== null && <p className="neg" role="alert">{t(error)}</p>}
          <div className="actions">
            <button type="button" className="btn primary" aria-disabled={busy} onClick={() => { void stop(); }}>{t('stop.done')}</button>
            {isLimit ? <Link className="btn quiet" to="?open=limit" preventScrollReset>{t('stop.raise')}</Link> : <Link className="btn quiet" to={`/radar/${test.product_id}`}>{t('test.go.on')}</Link>}
          </div>
        </li>
      </ol>
    </Question>
  );
}

function LimitSheet({ tested: { test, figures: { spent } }, onClose }: { tested: Tested; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { change } = useWriteTest();
  const [text, setText] = useState(digits(pesos(test.loss_limit, i18n)));
  const limit = parseAmount(text, 'COP', locale) ?? 0;
  const amount = { spent: pesos(spent, i18n) };
  const problem = (): Problem => {
    if (limit === 0) return { field: 'limit', text: amountProblem(text, 'COP', i18n) };
    return limit <= spent ? { field: 'limit', text: t('limit.low', amount) } : null;
  };
  return (
    <Sheet title={t('stop.raise')} onClose={onClose}>
      <CheckForm problem={problem} save={() => change(test.id, { loss_limit: limit })} onDone={onClose} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
        {(errorOf) => <Field label={t('start.limit')} className="big" name="limit" inputMode="decimal" autoComplete="off" value={text} error={errorOf('limit')} hint={t('limit.spent', amount)} onChange={({ target }) => { setText(target.value); }} />}
      </CheckForm>
    </Sheet>
  );
}

/** A test with its ads on. `panel` is what the address asks for: to stop it, or to raise the limit. */
export function Running({ tested, panel, moved, onMoved }: { tested: Tested; panel: string | null; moved: boolean; onMoved: () => void }) {
  const { t } = useI18n();
  const navigate = useNavigate();
  const { test, health } = tested;
  const page = `/radar/${test.product_id}`;
  if (health === 'limit' || panel === 'stop') {
    return (
      <>
        <StopSteps tested={tested} isLimit={health === 'limit'} moved={moved || health !== 'limit'} onMoved={onMoved} />
        <Spent tested={tested} title={t(health === 'limit' ? 'stop.spent' : 'test.spent')} />
        {panel === 'limit' && <LimitSheet tested={tested} onClose={() => { void navigate(page, { replace: true, preventScrollReset: true }); }} />}
      </>
    );
  }
  return (
    <>
      <HowItGoes tested={tested} health={health} moved={moved} />
      <Spent tested={tested} title={t('test.spent')}>
        <div className="actions"><Link className="btn" to={address('/ledger/orders', { open: 'new', product: test.product_id })}><Icon name="plus" />{t('test.order')}</Link></div>
      </Spent>
    </>
  );
}
