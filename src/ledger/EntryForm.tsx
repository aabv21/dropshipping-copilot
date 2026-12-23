import { type SyntheticEvent, useState } from 'react';

import { type EntryType, toMain } from '../../supabase/functions/_shared/ledger.ts';
import { type Currency, formatMoney, formatRate, parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type I18n, type MessageKey, useI18n } from '../i18n/index.ts';
import { type PickedProduct, ProductPicker } from '../products/ProductPicker.tsx';
import { useProductNamed } from '../products/useProducts.ts';
import { Field } from '../ui/Field.tsx';
import { Select } from '../ui/Select.tsx';
import { useTask } from '../ui/useTask.ts';
import { type EntryArgs, type EntryRow, type LedgerError, useWriteEntry } from './useEntries.ts';
import { useRate } from './useRate.ts';

const COMMON = ['product_cost', 'shipping', 'ad_spend'] as const;
// A sale isn't here: it is written by its order when it arrives.
const OTHERS = ['other', 'payment_fee', 'platform_fee', 'return_shipping', 'import_cost', 'refund', 'tool', 'tax', 'other_income'] as const;
const CURRENCIES: readonly { currency: Currency; name: MessageKey }[] = [{ currency: 'COP', name: 'form.cop' }, { currency: 'USD', name: 'form.usd' }];

/** What a person decides about an entry. The rest comes from the database. */
type Draft = Pick<EntryRow, 'type' | 'day' | 'amount_minor' | 'currency' | 'rate' | 'rate_source' | 'product_id' | 'order_id' | 'note'>;

type Problem = { field: 'amount' | 'rate' | 'day' | 'name'; text: string };

/** Only the number, to be edited. */
const digits = (text: string) => text.replace(/^\D+/, '');

/** Why an amount wasn't understood. "1.5" is the usual shortcut for thousands or for millions, and guessing would be off by a thousand. */
function amountProblem(text: string, currency: Currency, { locale, t }: I18n): string {
  const short = /^\D*(\d{1,3})[.,](\d{1,2})$/.exec(text.trim());
  if (currency === 'USD') return t('form.amount.usd');
  if (short === null) return t('budget.amount');
  const thousands = Math.round(Number(`${short[1] ?? ''}.${short[2] ?? ''}`) * 1_000);
  const [low, high] = [thousands, thousands * 1_000].map((minor) => formatMoney({ minor, currency }, locale));
  return t('form.amount.unclear', { low: low ?? '', high: high ?? '', example: digits(low ?? '') });
}

const argsOf = (id: string, { type, day, amount_minor, currency, rate, rate_source, product_id, order_id, note }: Draft): EntryArgs => ({
  p_id: id, p_type: type, p_day: day, p_amount: amount_minor, p_currency: currency,
  // The database looks up the official rate by itself.
  ...(rate_source === 'own' && rate !== null && { p_rate: rate }),
  ...(product_id !== null && { p_product: product_id }),
  ...(order_id !== null && { p_order: order_id }),
  ...(note !== null && { p_note: note }),
});

/** Records an entry that starts with what is in `start`, or corrects one. */
export function EntryForm({ corrects, start = corrects ?? {}, onSaved }: { corrects?: EntryRow; start?: Partial<Draft>; onSaved: (day: string) => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const write = useWriteEntry();
  const productNamed = useProductNamed();
  const { busy, error, run } = useTask<LedgerError>();
  // One per form, so tapping "Save" again after a lost answer can't record it twice.
  const [id] = useState(() => crypto.randomUUID());
  const today = dayOf(new Date());

  const [type, setType] = useState<EntryType | null>(start.type ?? null);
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
    if (type === null) return;
    const found = check();
    setProblem(found);
    if (found !== null) {
      const input = event.currentTarget.elements.namedItem(found.field);
      if (input instanceof HTMLElement) input.focus();
      return;
    }
    void run(async () => {
      let productId = product.id === '' ? null : product.id;
      if (product.name !== null) {
        const saved = await productNamed(product.name.trim());
        if ('error' in saved) return saved.error;
        productId = saved.id;
      }
      const typedNote = note?.trim() ?? '';
      const entry = argsOf(id, {
        type, day, currency, amount_minor: minor, rate: asksRate ? ownRate : null, rate_source: asksRate ? 'own' : null,
        product_id: productId, order_id: start.order_id ?? null, note: typedNote === '' ? null : typedNote,
      });
      const unchanged = corrects !== undefined && JSON.stringify(entry) === JSON.stringify(argsOf(id, corrects));
      const failure = unchanged ? null : await write(entry, corrects?.id);
      if (failure === null) onSaved(day);
      return failure;
    });
  };

  const isOther = OTHERS.some((other) => other === type);
  return (
    <form className="form" noValidate onSubmit={submit}>
      <div className="pick" role="radiogroup" aria-label={t('form.kinds')}>
        {COMMON.map((kind) => (
          <label key={kind}><input type="radio" name="kind" checked={type === kind} onChange={() => { setType(kind); }} />{t(`type.${kind}`)}</label>
        ))}
        <label><input type="radio" name="kind" checked={isOther} onChange={() => { setType('other'); }} />{t('form.kind.other')}</label>
      </div>
      {type !== null && (
        <>
          {isOther && (
            <Select label={t('form.kind')} name="type" value={type} onChange={({ target }) => { setType(target.value as EntryType); }}>
              {OTHERS.map((other) => <option key={other} value={other}>{t(`type.${other}`)}</option>)}
            </Select>
          )}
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
            {(start.order_id ?? null) === null && <ProductPicker label={t('form.product')} picked={product} error={problemOf('name')} onChange={changes(setProduct)} />}
            <Field label={t('form.day')} name="day" type="date" min="2000-01-01" max={today} value={day} error={problemOf('day')} onChange={({ target }) => { changes(setDay)(target.value); }} />
          </div>
          {note !== null && <Field label={t('form.note')} name="note" maxLength={280} autoComplete="off" autoFocus={note === ''} value={note} onChange={({ target }) => { setNote(target.value); }} />}
          {error !== null && <p className="neg" role="alert">{t(error)}</p>}
          <div className="actions">
            <button type="submit" className="btn primary" aria-disabled={busy}>{t(corrects === undefined ? 'form.save' : 'form.save.correction')}</button>
            {note === null && <button type="button" className="btn quiet" onClick={() => { setNote(''); }}>{t('form.note.add')}</button>}
          </div>
        </>
      )}
    </form>
  );
}
