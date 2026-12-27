import { type SyntheticEvent, useState } from 'react';

import { SALE_STATES, type SaleDraft } from '../../supabase/functions/_shared/assistant/types.ts';
import { formatMoney, parseAmount } from '../../supabase/functions/_shared/money.ts';
import { useAdsOn } from '../campaigns/useCampaign.ts';
import { AdHint, usedAds, WhichAd } from '../campaigns/WhichAd.tsx';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, useProductId } from '../products/useProducts.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import { type OrderRow, useWriteOrder } from './useOrders.ts';

type Problem = { field: 'amount' | 'product' | 'name' | 'units' | 'placed' | 'since'; text: string };

/** Records a sale, wherever it is, or changes what an order says. `start` is what a new one says already. `onSaved` gets the day it became income, or null if it hasn't. */
export function OrderForm({ order, start, product: about, onSaved }: { order?: OrderRow; start?: Omit<SaleDraft, 'do'> & { id: string }; product?: string | null | undefined; onSaved: (arrived: string | null) => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { save } = useWriteOrder();
  const productId = useProductId();
  const { busy, error, run } = useTask<MessageKey>();
  // One per form, so saving again after a lost answer changes the same order instead of adding another.
  const [id] = useState(() => order?.id ?? start?.id ?? crypto.randomUUID());
  const today = dayOf(new Date());

  const [amountText, setAmountText] = useState(() => {
    const minor = order?.amount_minor ?? start?.amount;
    return minor === undefined ? '' : digits(formatMoney({ minor, currency: 'COP' }, locale));
  });
  const [product, setProduct] = useState<PickedProduct>({ id: order?.product_id ?? start?.product ?? about ?? '', name: null });
  const [units, setUnits] = useState(String(order?.units ?? start?.units ?? 1));
  const [state, setState] = useState<SaleDraft['state']>(start?.state ?? 'placed');
  const [placedTyped, setPlaced] = useState(order?.placed_on ?? start?.placed ?? null);
  const [since, setSince] = useState(start?.since ?? today);
  const [note, setNote] = useState(order?.note ?? '');
  const [problem, setProblem] = useState<Problem | null>(null);
  const [adPicked, setAd] = useState({ campaign: order?.campaign_id ?? null, number: order?.ad_number ?? null });
  const problemOf = (...fields: Problem['field'][]) => (problem !== null && fields.includes(problem.field) ? problem.text : null);
  const changes = <T,>(set: (value: T) => void) => (value: T) => { set(value); setProblem(null); };

  // An order that arrived was hardly placed today, and what the assistant didn't hear isn't today either. Left empty, or the days it took would be made up.
  const placed = placedTyped ?? (state === 'delivered' || start?.placed === null ? '' : today);
  const campaign = useAdsOn(product.name === null ? product.id : '', placed);
  // Of those ads and no others: with another product or another day, what was said before no longer holds.
  const ad = campaign !== undefined && adPicked.campaign === campaign.id ? usedAds(campaign).find(({ number }) => number === adPicked.number)?.number ?? null : null;
  // While its ads can't be read, what it had is sent again: a change of price can't take it away.
  const kept = campaign === undefined && order?.product_id === product.id && order.campaign_id !== null && order.ad_number !== null ? { p_campaign: order.campaign_id, p_ad: order.ad_number } : {};
  const amount = parseAmount(amountText, 'COP', locale) ?? 0;
  const count = /^\d{1,5}$/.test(units.trim()) ? Number(units) : 0;
  /** The first thing that happened to it after being placed. */
  const next = order?.shipped_on ?? order?.delivered_on ?? order?.returned_on ?? order?.cancelled_on ?? null;

  const check = (): Problem | null => {
    if (amount === 0) return { field: 'amount', text: amountProblem(amountText, 'COP', i18n) };
    if (product.name?.trim() === '') return { field: 'name', text: t('product.name.missing') };
    if (product.name === null && product.id === '') return { field: 'product', text: t('sale.product.missing') };
    if (count < 1 || count > 10_000) return { field: 'units', text: t('sale.units.wrong') };
    if (placed < '2000-01-01' || placed > today) return { field: 'placed', text: t('form.day.wrong') };
    if (next !== null && placed > next) return { field: 'placed', text: t('order.placed.late', { day: dayName(next, locale) }) };
    if (order === undefined && state !== 'placed' && (since < placed || since > today)) return { field: 'since', text: t('order.day.wrong', { day: dayName(placed, locale) }) };
    return null;
  };
  const submit = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = check();
    setProblem(found);
    if (found !== null) {
      const input = event.currentTarget.elements.namedItem(found.field);
      if (input instanceof HTMLElement) input.focus();
      return;
    }
    void run(async () => {
      const picked = await productId(product);
      if ('error' in picked) return picked.error;
      const failure = await save({
        p_id: id, p_product: picked.id, p_units: count, p_amount: amount, p_placed_on: placed,
        ...(note.trim() !== '' && { p_note: note.trim() }),
        ...(campaign !== undefined && ad !== null ? { p_campaign: campaign.id, p_ad: ad } : kept),
        // Always said for a new one: a first try whose answer was lost may have left it in another state.
        ...(order === undefined && { p_state: state, p_state_day: state === 'placed' ? placed : since }),
      });
      if (failure === null) onSaved(order === undefined && state === 'delivered' ? since : null);
      return failure;
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <Field label={t('sale.amount')} className="big" name="amount" inputMode="decimal" autoComplete="off" autoFocus={order !== undefined || start !== undefined} value={amountText} error={problemOf('amount')}
        onChange={({ target }) => { changes(setAmountText)(target.value); }} />
      <div className="pair">
        <ProductPicker label={t('sale.product')} none={t('sale.product.none')} picked={product} error={problemOf('product', 'name')} onChange={changes(setProduct)} />
        <Field label={t('sale.units')} name="units" inputMode="numeric" autoComplete="off" value={units} error={problemOf('units')} onChange={({ target }) => { changes(setUnits)(target.value); }} />
      </div>
      {order === undefined && (
        <>
          <fieldset>
            <legend>{t('sale.state')}</legend>
            <div className="pick">
              {SALE_STATES.map((option) => (
                <label key={option}><input type="radio" name="state" checked={state === option} onChange={() => { changes(setState)(option); }} />{t(`sale.state.${option}`)}</label>
              ))}
            </div>
          </fieldset>
          {state !== 'delivered' && <p className="aside">{t('sale.pending')}</p>}
        </>
      )}
      <div className="pair">
        <Field label={t('sale.placed')} name="placed" type="date" min="2000-01-01" max={today} value={placed} error={problemOf('placed')} onChange={({ target }) => { changes(setPlaced)(target.value); }} />
        {order === undefined && state !== 'placed' && (
          <Field label={t(`sale.since.${state}`)} name="since" type="date" min={placed} max={today} value={since} error={problemOf('since')} onChange={({ target }) => { changes(setSince)(target.value); }} />
        )}
      </div>
      {campaign !== undefined && <WhichAd question={t('order.ad')} campaign={campaign} chosen={ad} onPick={(number) => { setAd({ campaign: campaign.id, number }); }}><AdHint campaign={campaign} /></WhichAd>}
      <Field label={t('sale.note')} name="note" maxLength={280} autoComplete="off" value={note} onChange={({ target }) => { setNote(target.value); }} />
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t(order === undefined ? 'sale.save' : 'order.save')}</button></div>
    </form>
  );
}
