import { type SyntheticEvent, useState } from 'react';

import { type EntryType, toMain } from '../../supabase/functions/_shared/ledger.ts';
import { type Currency, formatMoney, formatRate, parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { OrderForm } from '../orders/OrderForm.tsx';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, useProductId } from '../products/useProducts.ts';
import { Field } from '../ui/Field.tsx';
import { Select } from '../ui/Select.tsx';
import { useTask } from '../ui/useTask.ts';
import { amountProblem, digits } from './amounts.ts';
import { type EntryArgs, type EntryRow, useWriteEntry } from './useEntries.ts';
import { useRate } from './useRate.ts';

const COMMON = ['product_cost', 'shipping', 'ad_spend'] as const;
const OTHERS = ['other', 'payment_fee', 'platform_fee', 'return_shipping', 'import_cost', 'refund', 'tool', 'tax', 'other_income'] as const;
const CURRENCIES: readonly { currency: Currency; name: MessageKey }[] = [{ currency: 'COP', name: 'form.cop' }, { currency: 'USD', name: 'form.usd' }];

/** What a person decides about an entry. The rest comes from the database. */
type Draft = Pick<EntryRow, 'type' | 'day' | 'amount_minor' | 'currency' | 'rate' | 'rate_source' | 'product_id' | 'order_id' | 'note'>;

type Problem = { field: 'amount' | 'rate' | 'day' | 'name'; text: string };

const argsOf = (id: string, { type, day, amount_minor, currency, rate, rate_source, product_id, order_id, note }: Draft): EntryArgs => ({
  p_id: id, p_type: type, p_day: day, p_amount: amount_minor, p_currency: currency,
  // The database looks up the official rate by itself.
  ...(rate_source === 'own' && rate !== null && { p_rate: rate }),
  ...(product_id !== null && { p_product: product_id }),
  ...(order_id !== null && { p_order: order_id }),
  ...(note !== null && { p_note: note }),
});

type Saved = { onSaved: (day: string) => void };

/** Everything about an entry but its kind. */
function EntryFields({ id: given, type, corrects, start, onSaved }: { id: string | undefined; type: EntryType; corrects: EntryRow | undefined; start: Partial<Draft> } & Saved) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const productId = useProductId();
  const { busy, error, run } = useTask<MessageKey>();
  // One per form, so tapping "Save" again after a lost answer can't record it twice.
  const [id] = useState(() => given ?? crypto.randomUUID());
  /** A try reached the database, or may have: what it holds is no longer what the form started from. */
  const [sent, setSent] = useState(false);
  const today = dayOf(new Date());

  const [currency, setCurrency] = useState<Currency>(start.currency ?? 'COP');
  const [amountText, setAmountText] = useState(start.amount_minor === undefined ? '' : digits(formatMoney({ minor: start.amount_minor, currency }, locale)));
  // Null while the official rate is the one to use.
  const [rateText, setRateText] = useState(start.rate_source === 'own' ? digits(formatRate(start.rate ?? 0, locale)) : null);
  const [day, setDay] = useState(start.day ?? today);
  const [product, setProduct] = useState<PickedProduct>({ id: start.product_id ?? '', name: null });
  const [note, setNote] = useState(start.note ?? null);
  const [problem, setProblem] = useState<Problem | null>(null);
  const problemOf = (field: Problem['field']) => (problem?.field === field ? problem.text : null);
  /** Any change makes the last problem old. */
  const changes = <T,>(set: (value: T) => void) => (value: T) => { set(value); setProblem(null); };

  const dayIsFine = day >= '2000-01-01' && day <= today;
  const official = useRate(day, currency === 'USD' && dayIsFine);
  const asksRate = currency === 'USD' && (rateText !== null || official === null);
  const ownRate = asksRate ? (parseAmount(rateText ?? '', 'USD', locale) ?? 0) / 100 : 0;
  const rate = asksRate ? ownRate : official?.rate ?? 0;
  const minor = parseAmount(amountText, currency, locale) ?? 0;

  const check = (): Problem | null => {
    if (minor === 0) return { field: 'amount', text: amountProblem(amountText, currency, i18n) };
    if (asksRate && ownRate === 0) return { field: 'rate', text: t('usd.own.wrong') };
    if (product.name?.trim() === '') return { field: 'name', text: t('product.name.missing') };
    return dayIsFine ? null : { field: 'day', text: t('form.day.wrong') };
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
      const typedNote = note?.trim() ?? '';
      const entry = argsOf(id, {
        type, day, currency, amount_minor: minor, rate: asksRate ? ownRate : null, rate_source: asksRate ? 'own' : null,
        product_id: picked.id === '' ? null : picked.id, order_id: start.order_id ?? null, note: typedNote === '' ? null : typedNote,
      });
      const unchanged = !sent && corrects !== undefined && JSON.stringify(entry) === JSON.stringify(argsOf(id, corrects));
      const failure = unchanged ? null : await write(entry, corrects?.id);
      if (failure === null) onSaved(day);
      else if (failure !== 'save.offline') setSent(true);
      return failure;
    });
  };

  return (
    <form className="form" noValidate onSubmit={submit}>
      <Field label={t('form.amount')} className="big" name="amount" inputMode="decimal" autoComplete="off" autoFocus={corrects !== undefined} value={amountText} error={problemOf('amount')}
        onChange={({ target }) => { changes(setAmountText)(target.value); }} />
      <div className="pick" role="radiogroup" aria-label={t('form.currency')}>
        {CURRENCIES.map((option) => (
          <label key={option.currency}>
            <input type="radio" name="currency" checked={currency === option.currency} onChange={() => { changes(setCurrency)(option.currency); }} />{t(option.name)}
          </label>
        ))}
      </div>
      {currency === 'USD' && (
        <div className="aside form">
          {official === undefined && !asksRate && dayIsFine && <p>{t('budget.asking')}</p>}
          {official === null && <p>{t('usd.none')}</p>}
          {minor > 0 && rate > 0 && (
            <p>{t(asksRate ? 'usd.is' : 'usd.is.official', {
              pesos: formatMoney({ minor: toMain({ minor, currency }, rate), currency: 'COP' }, locale), rate: formatRate(rate, locale), day: dayName(official?.day ?? day, locale),
            })}</p>
          )}
          {asksRate && (
            <Field label={t('usd.own')} name="rate" inputMode="decimal" autoComplete="off" autoFocus={rateText === ''} value={rateText ?? ''} error={problemOf('rate')}
              onChange={({ target }) => { changes(setRateText)(target.value); }} />
          )}
          {official !== null && official !== undefined && (
            <div className="actions">
              <button type="button" className="btn quiet" onClick={() => { changes(setRateText)(asksRate ? null : ''); }}>{t(asksRate ? 'usd.official.use' : 'usd.own.use')}</button>
            </div>
          )}
        </div>
      )}
      <div className="pair">
        {/* An entry of an order is about the product of that order. */}
        {(start.order_id ?? null) === null && <ProductPicker label={t('form.product')} none={t('product.none')} picked={product} error={problemOf('name')} onChange={changes(setProduct)} />}
        <Field label={t('form.day')} name="day" type="date" min="2000-01-01" max={today} value={day} error={problemOf('day')} onChange={({ target }) => { changes(setDay)(target.value); }} />
      </div>
      {note !== null && <Field label={t('form.note')} name="note" maxLength={280} autoComplete="off" autoFocus={note === ''} value={note} onChange={({ target }) => { setNote(target.value); }} />}
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="submit" className="btn primary" aria-disabled={busy}>{t(corrects === undefined ? 'form.save' : 'form.save.correction')}</button>
        {note === null && <button type="button" className="btn quiet" onClick={() => { setNote(''); }}>{t('form.note.add')}</button>}
      </div>
    </form>
  );
}

/**
 * Records anything, starting with what is in `start`, or corrects an entry. The rest of the form waits for the kind, because a wrong one
 * chosen beforehand would misfile a cost in silence. A sale is an order, with its own form; it is offered only with `onSold`. `id` is for
 * something that may have been saved already, from outside the form.
 */
export function EntryForm({ id, corrects, start = corrects ?? {}, onSaved, onSold }: { id?: string; corrects?: EntryRow; start?: Partial<Draft>; onSold?: (arrived: string | null) => void } & Saved) {
  const { t } = useI18n();
  const [type, setType] = useState<EntryType | null>(start.type ?? null);
  // The refund of an order is written when the order comes back; the database takes no other.
  const others = (start.order_id ?? null) === null ? OTHERS : OTHERS.filter((other) => other !== 'refund');
  const isOther = OTHERS.some((other) => other === type);
  const pick = (kind: EntryType, name: string, checked = type === kind) => (
    <label key={kind}><input type="radio" name="kind" checked={checked} onChange={() => { setType(kind); }} />{name}</label>
  );
  return (
    <div className="form">
      <div className="pick" role="radiogroup" aria-label={t('form.kinds')}>
        {onSold !== undefined && pick('sale', t('form.kind.sale'))}
        {COMMON.map((kind) => pick(kind, t(`type.${kind}`)))}
        {pick('other', t('form.kind.other'), isOther)}
      </div>
      {isOther && type !== null && (
        <Select label={t('form.kind')} name="type" value={type} onChange={({ target }) => { setType(target.value as EntryType); }}>
          {others.map((other) => <option key={other} value={other}>{t(`type.${other}`)}</option>)}
        </Select>
      )}
      {type === 'sale' ? onSold !== undefined && <OrderForm product={start.product_id} onSaved={onSold} /> : type !== null && <EntryFields id={id} type={type} corrects={corrects} start={start} onSaved={onSaved} />}
    </div>
  );
}
