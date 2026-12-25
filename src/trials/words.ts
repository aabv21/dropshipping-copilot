import { REGION } from '../../supabase/functions/_shared/locale.ts';
import type { CostPart } from '../../supabase/functions/_shared/outcome.ts';
import { dayName } from '../i18n/dates.ts';
import type { I18n } from '../i18n/index.ts';
import { pesos } from '../market/words.ts';

export const sayOrders = (n: number, { t }: I18n) => t(n === 1 ? 'report.orders.one' : 'report.orders.other', { n });

/** What an ad spent and brought. */
export const sayGot = ({ spent, orders }: { spent: number; orders: number }, i18n: I18n) =>
  i18n.t(orders === 0 ? 'went.got.none' : 'went.got', { spent: pesos(spent, i18n), orders: sayOrders(orders, i18n) });

/** The days of a test with no ads written: how many, and the first one. */
export const sayUnwritten = ([first = '', ...others]: readonly string[], { locale, t }: I18n) =>
  t(others.length === 0 ? 'test.unwritten.one' : 'test.unwritten.other', { n: others.length + 1, day: dayName(first, locale) });

/** How many tests the budget still allows. "More", when some of it is already held by one. */
export const sayTests = ({ tests: n, held }: { tests: number; held: number }, { t }: I18n) =>
  t(held > 0 ? (n === 1 ? 'budget.more.one' : 'budget.more.other') : n === 1 ? 'budget.test.one' : 'budget.test.other', { n });

/** "producto, comisiones y envíos", for inside a sentence. */
export const sayCosts = (parts: readonly CostPart[], { locale, t }: I18n) =>
  new Intl.ListFormat(REGION[locale]).format(parts.map((part) => t(`part.${part}`).toLocaleLowerCase()));
