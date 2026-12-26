import { useState } from 'react';
import { Link } from 'react-router';

import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem } from '../ledger/amounts.ts';
import { useWriteEntry } from '../ledger/useEntries.ts';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import { HERE, sayRead } from '../meta/parts.tsx';
import { useByMeta } from '../meta/useMeta.ts';
import { Field } from '../ui/Field.tsx';
import { focusHere } from '../ui/focusHere.ts';
import { useTask } from '../ui/useTask.ts';
import type { Tested } from './useTested.ts';
import { useWriteTest } from './useTests.ts';

/** For the days with no ads, or already written together in one entry: the accounts don't take a zero. */
function AllWritten({ tested: { test }, onMoved }: { tested: Tested; onMoved: () => void }) {
  const { t } = useI18n();
  const { change } = useWriteTest();
  const { busy, error, run } = useTask<MessageKey>();
  return (
    <>
      <button type="button" className="btn" aria-disabled={busy} onClick={() => {
        void run(async () => {
          const failure = await change(test.id, { ads_complete_to: test.stopped_on ?? moveDay(dayOf(new Date()), -1) });
          if (failure === null) onMoved();
          return failure;
        });
      }}>{t('test.unwritten.none')}</button>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}

/** What was spent on ads, written once: it goes to the accounts, and the test reads it from there. The days that are missing go first. */
export function SpendForm({ tested, focus = false, onMoved, onSaved }: { tested: Tested; focus?: boolean; onMoved: () => void; onSaved?: () => void }) {
  const { test, figures } = tested;
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const today = dayOf(new Date());
  const last = test.stopped_on ?? today;
  // Another one after each save. Until then the same, so trying again can't write it twice.
  const [id, setId] = useState(() => crypto.randomUUID());
  const [text, setText] = useState('');
  /** Null while it is the first one missing, or today. */
  const [day, setDay] = useState<string | null>(null);
  const [noted, setNoted] = useState<number | null>(null);
  const amount = parseAmount(text, 'COP', locale) ?? 0;
  // What they write takes the place of what Meta said, so only what is theirs is already there.
  const already = (figures.days.get(today)?.spent ?? 0) - (figures.pending.get(today) ?? 0);
  const by = useByMeta(test.product_id);
  const [missing] = figures.unwritten;
  const when = day ?? missing ?? last;
  const asksDay = day !== null || missing !== undefined;
  const stop = test.stopped_on === null && <Link className="btn quiet" to="?open=stop">{t('test.stop')}</Link>;

  // Not in front of someone who is already writing.
  if (by !== null && !asksDay && noted === null && text === '') {
    return (
      <>
        <p ref={focus ? focusHere : undefined} tabIndex={-1}>{t('test.meta')}</p>
        <p className="muted small">{sayRead(by.meta, i18n)}</p>
        <div className="actions"><Link className="btn" to={HERE}>{t('meta.title')}</Link>{stop}</div>
      </>
    );
  }
  const problem = (): Problem => {
    if (amount === 0) return { field: 'amount', text: amountProblem(text, 'COP', i18n) };
    if (when >= test.started_on && when <= last) return null;
    const from = dayName(test.started_on, locale);
    return { field: 'day', text: test.stopped_on === null ? t('order.day.wrong', { day: from }) : t('test.day.wrong', { from, to: dayName(last, locale) }) };
  };
  return (
    <CheckForm problem={problem} save={() => write({ p_id: id, p_type: 'ad_spend', p_day: when, p_amount: amount, p_currency: 'COP', p_product: test.product_id })}
      onDone={() => {
        setNoted(amount);
        setText('');
        setDay(null);
        setId(crypto.randomUUID());
        onSaved?.();
      }}
      buttons={(busy) => (
        <>
          <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>
          {missing !== undefined && <AllWritten tested={tested} onMoved={onMoved} />}
          {!asksDay && <button type="button" className="btn quiet" onClick={() => { setDay(today); }}>{t('test.day.other')}</button>}
          {stop}
        </>
      )}>
      {(errorOf) => (
        <>
          <Field label={t(asksDay ? 'test.day' : already > 0 ? 'test.today.more' : 'test.today')} className="big" name="amount" inputMode="decimal" autoComplete="off" autoFocus={focus}
            hint={!asksDay && already > 0 ? t('test.today.noted', { amount: pesos(already, i18n) }) : null} value={text} error={errorOf('amount')}
            onChange={({ target }) => { setText(target.value); setNoted(null); }} />
          {asksDay && <Field label={t('form.day')} name="day" type="date" min={test.started_on} max={last} value={when} error={errorOf('day')} onChange={({ target }) => { setDay(target.value); }} />}
          <div role="status">{noted !== null && <p>{t('test.noted', { amount: pesos(noted, i18n) })}</p>}</div>
        </>
      )}
    </CheckForm>
  );
}
