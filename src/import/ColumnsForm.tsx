import { type ReactNode, useId, useState } from 'react';

import type { OrderState } from '../../supabase/functions/_shared/kpis.ts';
import type { EntryType } from '../../supabase/functions/_shared/ledger.ts';
import { dayName, dayOf } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { ProductPicker } from '../products/ProductPicker.tsx';
import { type PickedProduct, type Product, PRODUCT_LIMIT, useProducts } from '../products/useProducts.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { type AdSpend, toAds } from './ads.ts';
import { EXPENSES, type Field, FIELDS, guessColumns, type ImportKind, isForeign, isPersonal, KINDS, STATES } from './columns.ts';
import { withIds } from './ids.ts';
import { type Answers, type DayOrder, productLike, questionsOf, toExpenses, toOrders, type Wrong } from './rows.ts';
import { isShopify, readShopify, shopNames } from './shopify.ts';
import { simple, type Table } from './table.ts';
import type { Picks, Rows } from './useBring.ts';

/** A file whose columns were understood, ready to be looked at. */
export interface Understood {
  total: number; batch: Rows | { kind: 'ads'; rows: readonly AdSpend[] }; picks: Picks; problems: readonly Wrong[]; repeated: number; skipped: number;
  /** Orders of the shop in another currency, and those with more than one product. */
  foreign?: number; several?: number;
}

type Meaning = OrderState | EntryType | 'skip';
const ORDER_STATES = new Map<OrderState, MessageKey>([['placed', 'orders.placed'], ['shipped', 'orders.shipped'], ['delivered', 'order.step.delivered'], ['returned', 'order.step.returned'], ['cancelled', 'order.step.cancelled']]);
/** What has to be said of a file of each kind. Of an order, also its product: without one it can't be saved. */
const NEEDED: Record<ImportKind, readonly Field[]> = { orders: ['day', 'amount'], expenses: ['day', 'amount'], ads: ['day', 'ad', 'amount'] };
/** More than this many different texts is a column of something else, and nobody would answer that many questions. */
const MOST_MEANINGS = 30;
const MOST_PRODUCTS = 200;
const NEW = 'new';

/** What the file has, what the app understood of it, and what only the person knows. */
export function ColumnsForm({ kind, table, onDone }: { kind: ImportKind; table: Table; onDone: (understood: Understood) => void }) {
  const { locale, t } = useI18n();
  const name = useId();
  const query = useProducts();
  const products = query.data;
  // Its columns are always the same, so nothing is asked but the products.
  const isShop = kind === 'orders' && isShopify(table.headers);
  const [columns, setColumns] = useState<ReadonlyMap<number, Field>>(() => (isShop ? new Map() : guessColumns(kind, table.headers)));
  const [order, setOrder] = useState<DayOrder>();
  const [meant, setMeant] = useState<ReadonlyMap<string, Meaning | ''>>(new Map());
  const [picked, setPicked] = useState<ReadonlyMap<string, PickedProduct>>(new Map());

  const headerOf = (index: number) => table.headers[index]?.trim() || t('import.column.unnamed', { n: index + 1 });
  const columnOf = (field: Field) => [...columns].find(([, one]) => one === field)?.[0];
  const kindField = kind === 'orders' ? 'state' : 'kind';
  const found = questionsOf(table, columns, kindField);
  // Whose ads they are is asked in the review: most of them have the name that the app gave them.
  const asked = kind === 'ads' ? { ...found, kinds: [], products: [] } : isShop ? { day: found.day, kinds: [], products: shopNames(table).map((name) => [simple(name), name] as const) } : found;
  const meanings: readonly (readonly [Meaning, string])[] = kind === 'orders' ? [...ORDER_STATES].map(([state, label]) => [state, t(label)]) : EXPENSES.map((type) => [type, t(`type.${type}`)]);
  const meaningOf = (word: string) => meant.get(word) ?? (kind === 'orders' ? STATES.get(word) : meanings.find(([, label]) => simple(label) === word)?.[0] ?? KINDS.get(word)) ?? '';

  const pickOf = (word: string, text: string, all: readonly Product[]): PickedProduct => picked.get(word) ?? (word === '' ? { id: '', name: null } : { id: productLike(text, all)?.product.id ?? '', name: productLike(text, all) === null ? text : null });
  // An expense can be about no product.
  const productsAsked = kind === 'orders' ? asked.products : asked.products.filter(([word]) => word !== '');
  const doubts = productsAsked.filter(([word, text]) => productLike(text, products ?? [])?.isSame !== true || picked.has(word));

  const tooMany = (field: Field, found: readonly unknown[], most: number) => {
    const column = columnOf(field);
    return column === undefined || found.length <= most ? null : t('import.many', { column: headerOf(column), n: found.length });
  };
  const manyMeanings = tooMany(kindField, asked.kinds, MOST_MEANINGS);
  const manyProducts = tooMany('product', asked.products, MOST_PRODUCTS);

  const problem = (): Problem => {
    const missing = isShop ? undefined : NEEDED[kind].find((field) => columnOf(field) === undefined);
    if (missing === 'day' && kind === 'ads') return { field: 'column-0', text: t('import.missing.byday') };
    if (missing !== undefined) return { field: 'column-0', text: t('import.missing.column', { field: t(FIELDS[kind].get(missing) ?? 'import.pick') }) };
    const amount = headerOf(columnOf('amount') ?? 0);
    if (isForeign(amount)) return { field: 'column-0', text: t('import.foreign', { column: amount }) };
    if (manyMeanings !== null || manyProducts !== null) return { text: manyMeanings ?? manyProducts ?? '' };
    if (typeof asked.day !== 'string' && order === undefined) return { field: 'order', text: t('import.missing.order') };
    const unsaid = asked.kinds.find(([word]) => meaningOf(word) === '');
    if (unsaid !== undefined) return { field: `kind-${unsaid[0]}`, text: t('import.missing.kinds') };
    const nameless = productsAsked.find(([word, text]) => { const { id, name: typed } = pickOf(word, text, products ?? []); return id === '' && (typed ?? '').trim() === ''; });
    if (nameless !== undefined) return { field: picked.get('')?.name === '' ? 'name' : 'product', text: t('import.missing.product') };
    // Said here, where they are chosen: halfway through the file it would be too late.
    const had = products?.length ?? 0;
    const made = new Set(productsAsked.flatMap(([word, text]) => { const typed = pickOf(word, text, products ?? []).name; return typed === null || productLike(typed, products ?? [])?.isSame === true ? [] : [simple(typed)]; })).size;
    const room = Math.max(0, PRODUCT_LIMIT - had);
    return made <= room ? null : { text: t('import.full', { n: made, room, had, most: PRODUCT_LIMIT }) };
  };

  const save = async (): Promise<MessageKey | null> => {
    // They may still be on their way. What they leave to ask wasn't on the screen yet.
    const all = products ?? (await query.refetch({ cancelRefetch: false })).data;
    if (all === undefined) return 'load.failed';
    if (products === undefined && productsAsked.some(([, text]) => productLike(text, all)?.isSame !== true)) return 'import.missing.product';
    const answers: Answers = {
      order: typeof asked.day === 'string' ? asked.day : order ?? 'dmy', today: dayOf(new Date()),
      kinds: new Map(asked.kinds.flatMap(([word]) => { const meaning = meaningOf(word); return meaning === '' ? [] : [[word, meaning] as const]; })),
    };
    const picks = new Map(productsAsked.map(([word, text]) => [word, pickOf(word, text, all)] as const));
    const total = table.rows.length;
    if (isShop) {
      const { orders, ...rest } = readShopify(table, answers.today);
      onDone({ picks, ...rest, repeated: 0, skipped: 0, batch: { kind, isShop, rows: await withIds('order', orders) } });
    } else if (kind === 'orders') {
      const { orders, ...rest } = toOrders(table, columns, answers);
      onDone({ total, picks, ...rest, batch: { kind, isShop, rows: await withIds('order', orders) } });
    } else if (kind === 'ads') {
      const { spending, problems } = toAds(table, columns, answers);
      onDone({ total, picks, problems, repeated: 0, skipped: 0, batch: { kind, rows: spending } });
    } else {
      const { expenses, ...rest } = toExpenses(table, columns, answers);
      onDone({ total, picks, ...rest, repeated: 0, batch: { kind, rows: await withIds('expense', expenses) } });
    }
    return null;
  };

  const wrong = (text: string | null | undefined): ReactNode => text != null && <p className="neg" role="alert">{text}</p>;
  return (
    <CheckForm problem={problem} save={save} onDone={() => undefined}
      buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('import.next')}</button>}>
      {(errorOf) => (
        <div className="pairs">
          {!isShop && <section className="card bleed" aria-label={t('import.column')}>
            <table className="parts columns-of">
              <thead><tr><th scope="col">{t('import.column')}</th><th scope="col">{t('import.is')}</th></tr></thead>
              <tbody>
                {table.headers.map((_, index) => {
                  const header = headerOf(index);
                  const sample = table.rows.find(({ cells }) => (cells[index] ?? '') !== '')?.cells[index] ?? '';
                  return (
                    <tr key={index}>
                      <th scope="row"><strong>{header}</strong><br /><span className="muted small">{isPersonal(header) ? t('import.personal') : sample.slice(0, 60)}</span></th>
                      <td>
                        <select name={`column-${String(index)}`} aria-label={header} value={columns.get(index) ?? ''} onChange={({ target }) => {
                          const field = target.value as Field | '';
                          // A thing is in one column only: the one that had it lets it go.
                          const others = [...columns].filter(([at, one]) => at !== index && one !== field);
                          setColumns(new Map(field === '' ? others : [...others, [index, field]]));
                        }}>
                          <option value="">{t('import.skip')}</option>
                          {[...FIELDS[kind]].map(([field, label]) => <option key={field} value={field}>{t(label)}</option>)}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {wrong(errorOf('column-0'))}
            {kind === 'orders' && columnOf('number') === undefined && <p className="muted small">{t('import.numberless')}</p>}
          </section>}
          {(typeof asked.day !== 'string' || asked.kinds.length > 0 || doubts.length > 0) && (
            <section className="card bleed" aria-label={t('import.what.means')}>
              {typeof asked.day !== 'string' && (
                <>
                  <h2>{t('import.order')}</h2>
                  <fieldset>
                    <legend>{t('import.order.is', { example: asked.day.example })}</legend>
                    <div className="pick">
                      {(['dmy', 'mdy'] as const).map((one) => typeof asked.day !== 'string' && (
                        <label key={one}><input id={one === 'dmy' ? 'order' : undefined} type="radio" name={name} checked={order === one} onChange={() => { setOrder(one); }} />{dayName(asked.day[one], locale)}</label>
                      ))}
                    </div>
                    {wrong(errorOf('order'))}
                  </fieldset>
                </>
              )}
              {asked.kinds.length > 0 && <h2>{t(kind === 'orders' ? 'import.states' : 'import.kinds')}</h2>}
              {manyMeanings === null ? (
                <table className="parts columns-of">
                  <tbody>
                    {asked.kinds.map(([word, text]) => {
                      const label = text !== '' ? text : t(columnOf(kindField) !== undefined ? 'import.blank' : kind === 'orders' ? 'import.all.orders' : 'import.all.expenses');
                      return (
                        <tr key={word}>
                          <th scope="row">{label}</th>
                          <td>
                            <select name={`kind-${word}`} aria-label={label} value={meaningOf(word)} onChange={({ target }) => { setMeant(new Map([...meant, [word, target.value as Meaning | '']])); }}>
                              <option value="">{t('import.pick')}</option>
                              {meanings.map(([value, said]) => <option key={value} value={value}>{said}</option>)}
                              <option value="skip">{t('import.skip.these')}</option>
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              ) : <p>{manyMeanings}</p>}
              {wrong(asked.kinds.map(([word]) => errorOf(`kind-${word}`)).find((text) => text !== null))}
              {doubts.length > 0 && <h2>{t('import.products')}</h2>}
              {manyProducts !== null && <p>{manyProducts}</p>}
              {manyProducts === null && doubts.some(([word]) => word === '') && (
                <ProductPicker label={t(columnOf('product') === undefined ? 'import.all.orders' : 'import.blank')} none={t('import.pick')} picked={pickOf('', '', [])} error={errorOf('product') ?? errorOf('name')}
                  onChange={(pick) => { setPicked(new Map([...picked, ['', pick]])); }} />
              )}
              {manyProducts === null && doubts.some(([word]) => word !== '') && (
                <table className="parts columns-of">
                  <tbody>
                    {doubts.filter(([word]) => word !== '').map(([word, text]) => (
                      <tr key={word}>
                        <th scope="row">{text}</th>
                        <td>
                          <select aria-label={text} value={pickOf(word, text, products ?? []).name === null ? pickOf(word, text, products ?? []).id : NEW}
                            onChange={({ target }) => { setPicked(new Map([...picked, [word, target.value === NEW ? { id: '', name: text } : { id: target.value, name: null }]])); }}>
                            <option value={NEW}>{t('import.new')}</option>
                            {products?.map(({ id, name: called }) => <option key={id} value={id}>{called}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <DataNotice query={query} />
            </section>
          )}
        </div>
      )}
    </CheckForm>
  );
}
