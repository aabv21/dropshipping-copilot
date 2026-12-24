import { useState } from 'react';
import { Link } from 'react-router';

import type { Draft } from '../../supabase/functions/_shared/assistant/types.ts';
import { capital, weekdayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { useWriteEntry } from '../ledger/useEntries.ts';
import { pesos } from '../market/words.ts';
import { useTested } from '../trials/useTested.ts';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';

export type EntryDraft = Extract<Draft, { do: 'entry' }>;
/** What the person did with it: the day it was saved on, or nothing. */
export type Done = { day: string } | 'left';

/** An expense that the assistant prepared. It isn't in the accounts until the person says so. `id` is the one it will have there, so saving it twice leaves one. */
export function DraftCard({ id, draft, done, nameOf, onDone, onChange }: { id: string; draft: EntryDraft; done: Done | undefined; nameOf: (product: string) => string | undefined; onDone: (done: Done) => void; onChange: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { type, amount, day, product } = draft;
  const write = useWriteEntry();
  const { busy, error, run } = useTask<MessageKey>();
  const [pressed, setPressed] = useState(false);
  const test = useTested().tested?.find(({ test: { product_id, stopped_on, started_on } }) => product_id === product && stopped_on === null && day >= started_on);

  if (done === 'left') return <p ref={pressed ? focusHere : undefined} tabIndex={-1}>{t('draft.left')}</p>;
  if (done !== undefined) {
    return (
      <>
        <p ref={pressed ? focusHere : undefined} tabIndex={-1} className="pos"><Icon name="check" />{t('draft.saved')}</p>
        <div className="actions"><Link className="btn" to={address('/ledger', { month: done.day.slice(0, 7), open: id })}>{t('talk.see.product')}</Link></div>
      </>
    );
  }
  const save = () => {
    setPressed(true);
    void run(async () => {
      const failure = await write({ p_id: id, p_type: type, p_day: day, p_amount: amount, p_currency: 'COP', ...(product !== null && { p_product: product }) });
      if (failure === null) onDone({ day });
      return failure;
    });
  };
  const rows: [MessageKey, string | undefined][] = [
    [type === 'other_income' ? 'draft.income' : 'draft.cost', t(`type.${type}`)], ['form.amount', pesos(amount, i18n)], ['draft.day', capital(weekdayName(day, locale))], ['entry.product', product === null ? undefined : nameOf(product)],
  ];
  return (
    <div className="draft">
      <h4>{t('draft.ask')}</h4>
      <table className="parts"><tbody>{rows.map(([name, value]) => value !== undefined && <tr key={name}><th scope="row">{t(name)}</th><td>{value}</td></tr>)}</tbody></table>
      {type === 'ad_spend' && test !== undefined && <p>{t('draft.limit', { spent: pesos(test.figures.spent + amount, i18n), limit: pesos(test.test.loss_limit, i18n) })}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="button" className="btn primary" aria-disabled={busy} onClick={save}>{t('draft.save')}</button>
        <button type="button" className="btn" onClick={onChange}>{t('draft.change')}</button>
        <button type="button" className="btn quiet" onClick={() => { setPressed(true); onDone('left'); }}>{t('draft.leave')}</button>
      </div>
    </div>
  );
}
