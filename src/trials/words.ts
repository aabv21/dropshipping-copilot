import { REGION } from '../../supabase/functions/_shared/locale.ts';
import type { CostPart } from '../../supabase/functions/_shared/outcome.ts';
import type { I18n } from '../i18n/index.ts';

export const sayOrders = (n: number, { t }: I18n) => t(n === 1 ? 'report.orders.one' : 'report.orders.other', { n });

/** "producto, comisiones y envíos", for inside a sentence. */
export const sayCosts = (parts: readonly CostPart[], { locale, t }: I18n) =>
  new Intl.ListFormat(REGION[locale]).format(parts.map((part) => t(`part.${part}`).toLocaleLowerCase()));
