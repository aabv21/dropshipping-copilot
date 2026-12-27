import type { MessageKey } from '../i18n/index.ts';

/** What the database refuses, and what the person reads. */
const REFUSALS = new Map<string, MessageKey>([
  ['already_saved', 'ledger.already_saved'],
  ['already_corrected', 'ledger.already_corrected'],
  ['no_rate', 'usd.none'],
  ['day_out_of_range', 'form.day.wrong'],
  ['moved_elsewhere', 'order.elsewhere'],
  ['too_many_products', 'product.full'],
]);

/** Why something wasn't saved. Null when it was. */
export function failureOf({ error, status }: { error: { message: string } | null; status: number }): MessageKey | null {
  if (error === null) return null;
  // Status 0 is a request that never got an answer.
  return status === 0 ? 'save.unsure' : REFUSALS.get(error.message) ?? 'save.failed';
}
