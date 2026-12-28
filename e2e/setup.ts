import { admin } from '../integration/stack.ts';

/** A new local database has no dollar rate until its first scheduled run. If there is one for today, it stays. */
export default async function setup() {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Bogota' }).format(new Date());
  const { error } = await admin.from('exchange_rates')
    .upsert({ day, base: 'USD', quote: 'COP', rate: 3_450, source: 'e2e' }, { onConflict: 'day,base,quote', ignoreDuplicates: true });
  if (error !== null) throw error;
  // Never left behind: it is not a real rate.
  return async () => { await admin.from('exchange_rates').delete().eq('source', 'e2e'); };
}
