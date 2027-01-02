import { useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { Link } from 'react-router';

import { parseAmount } from '../../supabase/functions/_shared/money.ts';
import { dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { amountProblem, digits } from '../ledger/amounts.ts';
import { ENTRIES, useEntries, useWriteEntry } from '../ledger/useEntries.ts';
import { readAgain } from '../lib/readAgain.ts';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { formatNumber, pesos } from '../market/words.ts';
import type { Tested } from '../trials/useTested.ts';
import { useWriteTest } from '../trials/useTests.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Field } from '../ui/Field.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { type CampaignRow, useWriteAds } from './useCampaign.ts';
import { usedAds } from './WhichAd.tsx';

/** The most the table keeps. */
const MOST_CONTACTS = 1_000_000_000;

/** What Meta says of each ad since it began. They are totals, so a day that was missed doesn't matter; what the accounts lack is offered. */
export function CountSheet({ tested: { test, figures: { spent: all, pending, unwritten } }, campaign, onClose }: { tested: Tested; campaign: CampaignRow; onClose: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const client = useQueryClient();
  const write = useWriteEntry();
  const writeAds = useWriteAds();
  const { change } = useWriteTest();
  const ads = usedAds(campaign);
  const today = dayOf(new Date());
  const last = test.stopped_on ?? today;
  const entries = useEntries({ from: test.started_on, to: last });
  // One per panel, so trying again after a lost answer can't write it twice.
  const [id] = useState(() => crypto.randomUUID());
  const [spent, setSpent] = useState(() => new Map(ads.map(({ number, spent_minor: minor }) => [number, minor === null ? '' : digits(pesos(minor, i18n))])));
  const [contacts, setContacts] = useState(() => new Map(ads.map(({ number, contacts: n }) => [number, n === null ? '' : formatNumber(n, i18n)])));
  /** Which button was pressed: this one leaves the accounts alone. */
  const onlySave = useRef(false);

  const amountOf = (text: string | undefined) => parseAmount(text ?? '', 'COP', locale);
  const read = ads.map((ad) => ({ ad, amount: amountOf(spent.get(ad.number)), people: contacts.get(ad.number)?.trim() ?? '' }));
  const sum = read.some(({ amount }) => amount === null) ? null : read.reduce((total, { amount }) => total + (amount ?? 0), 0);
  // It is written on that day, and takes the place of what only Meta had said of it. What it says of the others is counted already.
  const noted = all - (pending.get(last) ?? 0);
  const left = sum === null ? 0 : sum - noted;
  /** What was spent on ads those days with no product: it may be this same money. */
  const loose = entries.data?.filter(({ type, product_id }) => type === 'ad_spend' && product_id === null).reduce((total, { main_minor }) => total + main_minor, 0) ?? 0;

  const problem = (): Problem => {
    for (const { ad: { number }, amount, people } of read) {
      const text = spent.get(number) ?? '';
      if (amount === null) return { field: `spent-${String(number)}`, text: text.trim() === '' ? t('went.count.missing') : amountProblem(text, 'COP', i18n) };
      const n = people === '' ? 0 : amountOf(people);
      if (n === null || n > MOST_CONTACTS) return { field: `contacts-${String(number)}`, text: t('went.count.wrong') };
    }
    return null;
  };
  const save = async (): Promise<MessageKey | null> => {
    const failure = await writeAds(campaign.id, read.map(({ ad, amount, people }) => ({ ...ad, spent_minor: amount, contacts: people === '' ? null : amountOf(people), counted_on: today })));
    if (failure !== null || onlySave.current || left < 0) return failure;
    if (left > 0) {
      const refused = await write({ p_id: id, p_type: 'ad_spend', p_day: last, p_amount: left, p_currency: 'COP', p_product: test.product_id });
      if (refused !== null) return refused;
      // Opened again with the old total, it would offer the same money twice.
      await readAgain(client, ENTRIES);
    }
    // The accounts have all that Meta says, so no day is missing.
    return unwritten.length === 0 ? null : change(test.id, { ads_complete_to: test.stopped_on ?? moveDay(today, -1) });
  };
  if (entries.data === undefined) return <Sheet title={t('went.count')} onClose={onClose}><DataNotice query={entries} /></Sheet>;
  const said = sum === null ? null : { sum: pesos(sum, i18n), noted: pesos(noted, i18n), left: pesos(left, i18n) };
  return (
    <Sheet title={t('went.count')} onClose={onClose}>
      <p>{t('went.count.what')} <Link to="/ledger/import?what=ads">{t('went.count.file')}</Link></p>
      <p className="muted small">{t('camp.tiktok.panel')}</p>
      <CheckForm problem={problem} save={save} onDone={onClose} buttons={(busy) => {
        const button = (label: MessageKey, only: boolean) => <button type="submit" className={`btn ${only === (loose > 0) ? 'primary' : ''}`} aria-disabled={busy} onClick={() => { if (!busy) onlySave.current = only; }}>{t(label)}</button>;
        if (left <= 0) return button('guide.save.one', false);
        // Enter presses the first one, so it is never the one that could write the same money twice.
        return loose > 0 ? <>{button('went.count.only', true)}{button('went.count.both', false)}</> : <>{button('went.count.both', false)}{button('went.count.only', true)}</>;
      }}>
        {(errorOf) => (
          <>
            {ads.map(({ number, angle }) => (
              <fieldset key={number}>
                <legend>{number}. {t(`camp.angle.${angle}`)}</legend>
                <div className="pair">
                  <Field label={t('went.count.spent')} name={`spent-${String(number)}`} inputMode="decimal" autoComplete="off" value={spent.get(number) ?? ''} error={errorOf(`spent-${String(number)}`)}
                    onChange={({ target }) => { setSpent(new Map(spent).set(number, target.value)); }} />
                  <Field label={t(campaign.channel === 'shop' ? 'went.count.clicks' : 'went.count.chats')} name={`contacts-${String(number)}`} inputMode="numeric" autoComplete="off" value={contacts.get(number) ?? ''} error={errorOf(`contacts-${String(number)}`)}
                    onChange={({ target }) => { setContacts(new Map(contacts).set(number, target.value)); }} />
                </div>
              </fieldset>
            ))}
            {said !== null && <p>{t(left > 0 ? 'went.count.more' : left === 0 ? 'went.count.same' : 'went.count.less', said)}</p>}
            {left > 0 && loose > 0 && <p>{t('went.count.loose', { loose: pesos(loose, i18n) })} <Link to="/ledger">{t('went.count.loose.go')}</Link></p>}
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
