import { type ReactNode, useState } from 'react';
import { Link } from 'react-router';

import type { Draft, SaleDraft } from '../../supabase/functions/_shared/assistant/types.ts';
import { useAdsOn } from '../campaigns/useCampaign.ts';
import { AdHint, WhichAd } from '../campaigns/WhichAd.tsx';
import { capital, weekdayName } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { address } from '../ledger/place.ts';
import { useWriteEntry } from '../ledger/useEntries.ts';
import { pesos } from '../market/words.ts';
import { useWriteOrder } from '../orders/useOrders.ts';
import { useTested } from '../trials/useTested.ts';
import { focusHere } from '../ui/focusHere.ts';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';

type EntryDraft = Extract<Draft, { do: 'entry' }>;
/** What the person did with it: the day it was saved on, null for a sale, which is found without it, or nothing. */
export type Done = { day: string | null } | 'left';

/** `id` is the one it will have once it is saved, so saving it twice leaves one. */
interface About { id: string; done: Done | undefined; nameOf: (product: string) => string | undefined; onDone: (done: Done) => void; onChange: () => void }

/** What was prepared, and what to do with it. With `lacks`, it can't be saved from here. */
function Card({ rows, lacks, done, saved, to, save, day, onDone, onChange, children }: Pick<About, 'done' | 'onDone' | 'onChange'> & {
  rows: readonly (readonly [MessageKey, string | undefined])[]; lacks?: MessageKey | undefined; saved: MessageKey; to: string; save: () => Promise<MessageKey | null>; day: string | null; children?: ReactNode;
}) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<MessageKey>();
  const [pressed, setPressed] = useState(false);
  if (done === 'left') return <p ref={pressed ? focusHere : undefined} tabIndex={-1}>{t('draft.left')}</p>;
  if (done !== undefined) {
    return (
      <>
        <p ref={pressed ? focusHere : undefined} tabIndex={-1} className="pos"><Icon name="check" />{t(saved)}</p>
        <div className="actions"><Link className="btn" to={to}>{t('talk.see.product')}</Link></div>
      </>
    );
  }
  const press = () => {
    setPressed(true);
    void run(async () => {
      const failure = await save();
      if (failure === null) onDone({ day });
      return failure;
    });
  };
  return (
    <div className="draft">
      <h4>{t('draft.ask')}</h4>
      <table className="parts"><tbody>{rows.map(([name, value]) => value !== undefined && <tr key={name}><th scope="row">{t(name)}</th><td>{value}</td></tr>)}</tbody></table>
      {children}
      {lacks !== undefined && <p>{t(lacks)}</p>}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        {lacks === undefined && <button type="button" className="btn primary" aria-disabled={busy} onClick={press}>{t('draft.save')}</button>}
        <button type="button" className={lacks === undefined ? 'btn' : 'btn primary'} onClick={onChange}>{t(lacks === undefined ? 'draft.change' : 'draft.complete')}</button>
        <button type="button" className="btn quiet" onClick={() => { setPressed(true); onDone('left'); }}>{t('draft.leave')}</button>
      </div>
    </div>
  );
}

function EntryCard({ draft: { type, amount, day, product }, id, nameOf, ...rest }: About & { draft: EntryDraft }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const test = useTested().tested?.find(({ test: { product_id, stopped_on, started_on } }) => product_id === product && stopped_on === null && day >= started_on);
  const month = (rest.done !== 'left' && rest.done?.day) || day;
  return (
    <Card {...rest} day={day} lacks={product !== null && nameOf(product) === undefined ? 'draft.product.missing' : undefined} saved="draft.saved" to={address('/ledger', { month: month.slice(0, 7), open: id })}
      rows={[[type === 'other_income' ? 'draft.income' : 'draft.cost', t(`type.${type}`)], ['form.amount', pesos(amount, i18n)], ['draft.day', capital(weekdayName(day, locale))], ['entry.product', product === null ? undefined : nameOf(product)]]}
      save={() => write({ p_id: id, p_type: type, p_day: day, p_amount: amount, p_currency: 'COP', ...(product !== null && { p_product: product }) })}>
      {type === 'ad_spend' && test !== undefined && <p>{t('draft.limit', { spent: pesos(test.figures.spent + amount, i18n), limit: pesos(test.test.loss_limit, i18n) })}</p>}
    </Card>
  );
}

function SaleCard({ draft: { product, units, amount, state, placed, since }, id, nameOf, ...rest }: About & { draft: SaleDraft }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { save } = useWriteOrder();
  const campaign = useAdsOn(product, placed ?? '');
  const [ad, setAd] = useState<Parameters<Parameters<typeof WhichAd>[0]['onPick']>[0]>(null);
  const dayOn = (day: string) => capital(weekdayName(day, locale));
  return (
    <Card {...rest} day={null} saved="draft.sold" to={address('/ledger/orders', { open: id })} lacks={nameOf(product) === undefined ? 'draft.product.missing' : placed === null ? 'draft.placed.missing' : undefined}
      rows={[
        ['sale.product', nameOf(product)], ['sale.units', String(units)], ['sale.amount', pesos(amount, i18n)], ['sale.state', t(`sale.state.${state}`)],
        ['sale.placed', placed === null ? undefined : dayOn(placed)], ...(state === 'placed' ? [] : [[`sale.since.${state}`, dayOn(since)] as const]),
      ]}
      save={async () => {
        const failure = await save({
          p_id: id, p_product: product, p_units: units, p_amount: amount, p_placed_on: placed ?? since, p_state: state, p_state_day: since,
          ...(campaign !== undefined && ad !== null && { p_campaign: campaign.id, p_ad: ad }),
        });
        // A first try whose answer was lost did save it, and it moved on since.
        return failure === 'ledger.already_saved' ? null : failure;
      }}>
      {campaign !== undefined && <WhichAd question={t('order.ad')} campaign={campaign} chosen={ad} onPick={setAd}><AdHint campaign={campaign} /></WhichAd>}
      {state !== 'delivered' && <p>{t('sale.pending')}</p>}
    </Card>
  );
}

/** An expense or a sale that the assistant prepared. It isn't in the accounts until the person says so. */
export const DraftCard = ({ draft, ...about }: About & { draft: EntryDraft | SaleDraft }) =>
  (draft.do === 'sale' ? <SaleCard draft={draft} {...about} /> : <EntryCard draft={draft} {...about} />);
