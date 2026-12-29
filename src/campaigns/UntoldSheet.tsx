import { useState } from 'react';

import { dayName } from '../i18n/dates.ts';
import { useI18n } from '../i18n/index.ts';
import { CheckForm } from '../market/CheckForm.tsx';
import { pesos } from '../market/words.ts';
import { numberOf } from '../orders/steps.ts';
import { useOrdersOf, useWriteOrder } from '../orders/useOrders.ts';
import type { Tested } from '../trials/useTested.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import type { AdRow, CampaignRow } from './useCampaign.ts';
import { AdHint, WhichAd } from './WhichAd.tsx';

/** The orders of a test that don't say their ad, all in one place: those from a file never do. */
export function UntoldSheet({ tested: { test, figures: { untold } }, campaign, onClose }: { tested: Tested; campaign: CampaignRow; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { save } = useWriteOrder();
  const orders = useOrdersOf([test.product_id], test.started_on);
  const [chosen, setChosen] = useState<ReadonlyMap<string, AdRow['number']>>(new Map());
  // Each one leaves the list when it says its ad, but not while the panel is still saving the others.
  const [asked] = useState(untold);
  // Like the list of the supplier, to go through both at once.
  const mine = (orders.data ?? []).filter(({ id }) => asked.includes(id))
    .sort((a, b) => a.placed_on.localeCompare(b.placed_on) || (numberOf(a) ?? '').localeCompare(numberOf(b) ?? '', undefined, { numeric: true }));
  const pick = (id: string) => (number: AdRow['number'] | null) => {
    const next = new Map(chosen);
    if (number === null) next.delete(id); else next.set(id, number);
    setChosen(next);
  };
  const saveAll = async () => {
    const failures = await Promise.all(mine.flatMap(({ id, product_id, units, amount_minor, placed_on, note }) => {
      const number = chosen.get(id);
      return number === undefined ? [] : [save({ p_id: id, p_product: product_id, p_units: units, p_amount: amount_minor, p_placed_on: placed_on, ...(note !== null && { p_note: note }), p_campaign: campaign.id, p_ad: number })];
    }));
    return failures.find((failure) => failure !== null) ?? null;
  };
  return (
    <Sheet title={t('went.untold.which')} onClose={onClose}>
      <AdHint campaign={campaign} />
      <DataNotice query={orders} />
      {orders.data !== undefined && (
        <CheckForm problem={() => null} save={saveAll} onDone={onClose} buttons={(busy) => <button type="submit" className="btn primary" aria-disabled={busy}>{t('guide.save.one')}</button>}>
          {() => mine.map((order) => {
            const { id, amount_minor: amount, placed_on: day, note } = order;
            const number = numberOf(order);
            // Several from one file may have the same price and day: the number tells them apart.
            const known = [`${pesos(amount, i18n)}, ${dayName(day, locale)}`, number && t('order.number', { number }), note].filter((part) => part !== null && part !== '');
            return <WhichAd key={id} question={known.join('. ')} campaign={campaign} chosen={chosen.get(id) ?? null} onPick={pick(id)} />;
          })}
        </CheckForm>
      )}
    </Sheet>
  );
}
