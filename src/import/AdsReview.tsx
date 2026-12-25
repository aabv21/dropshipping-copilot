import { useMemo, useState } from 'react';

import { adName } from '../../supabase/functions/_shared/campaign/guide.ts';
import { type CampaignRow, useCampaigns, useWriteAds } from '../campaigns/useCampaign.ts';
import { usedAds } from '../campaigns/WhichAd.tsx';
import { dayName, dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { useEntries } from '../ledger/useEntries.ts';
import { Ask } from '../market/CheckForm.tsx';
import { formatNumber, pesos } from '../market/words.ts';
import { useProducts } from '../products/useProducts.ts';
import { useTests, useWriteTest } from '../trials/useTests.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';
import { useTask } from '../ui/useTask.ts';
import { type AdSpend, type Begun, sortAds, testsByAd } from './ads.ts';
import { rowId } from './ids.ts';
import { MOST_PROBLEMS, Problems } from './Problems.tsx';
import type { Wrong } from './rows.ts';
import { simple } from './table.ts';
import { type Brought, useBring } from './useBring.ts';

/** The tests that began with ads of the app, with what the file needs to find its place in them. */
function useBegun() {
  const [campaigns, tests, products] = [useCampaigns(), useTests(), useProducts()];
  const begun = useMemo(() => {
    if (campaigns.data === undefined || tests.data === undefined || products.data === undefined) return undefined;
    return tests.data.flatMap(({ id, product_id: product, started_on, stopped_on, ads_complete_to: complete_to }): (Begun & { campaign: CampaignRow })[] => {
      const campaign = campaigns.data.find((one) => one.id === id);
      const name = products.data.find((one) => one.id === product)?.name;
      return campaign === undefined || name === undefined ? [] : [{ id, product, name, started_on, stopped_on, complete_to, ads: usedAds(campaign), campaign }];
    });
  }, [campaigns.data, products.data, tests.data]);
  return { begun, products: products.data ?? [], waiting: [campaigns, tests, products].find(({ data }) => data === undefined) };
}

/** What bringing a file of Meta will do, before doing it: the days that go to the accounts, and the numbers of each ad. */
export function AdsReview({ rows, problems, onDone, onLeave }: { rows: readonly AdSpend[]; problems: readonly Wrong[]; onDone: (brought: Brought) => void; onLeave: () => void }) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const bring = useBring();
  const writeAds = useWriteAds();
  const { change } = useWriteTest();
  const { busy, error, run } = useTask<MessageKey>();
  const { begun, products, waiting } = useBegun();
  const [picks, setPicks] = useState<ReadonlyMap<string, string>>(new Map());
  const [sure, setSure] = useState<ReadonlySet<string>>(new Set());

  const today = dayOf(new Date());
  const testsOf = testsByAd(begun ?? []);
  const dates = rows.map(({ day }) => day).sort();
  // Also from before the file: that says whether it has all of a test.
  const starts = rows.flatMap(({ ad }) => testsOf(ad).map(({ test }) => test.started_on));
  const entries = useEntries({ from: [...starts, dates[0] ?? today].sort()[0] ?? today, to: dates.at(-1) ?? today });
  if (begun === undefined || entries.data === undefined) return <DataNotice query={waiting ?? entries} />;

  const { from, days, tests, unknown } = sortAds(rows, { begun, entries: entries.data, picks, sure, today });
  const fresh = days.filter(({ state }) => state === 'fresh');
  const whole = tests.filter(({ state }) => state === 'whole');
  const updated = whole.flatMap(({ ads }) => ads).length;
  const plural = (n: number) => (n === 1 ? 'one' as const : 'other' as const);
  const nameOf = (product: string) => products.find(({ id }) => id === product)?.name ?? '';
  const isOfMany = new Set(days.map(({ product }) => product)).size > 1;
  const shown = days.filter(({ state }) => state !== 'today');
  const sum = rows.reduce((total, { amount }) => total + amount, 0);

  const go = () => {
    void run(async () => {
      // The money first: with the numbers of the ads alone, it would look written.
      const ids = await Promise.all(fresh.map(({ product, day, nth }) => rowId(['ads', product, day], nth)));
      const spending = fresh.map(({ product, day, amount }, index) => ({ id: ids[index] ?? '', at: index, key: [], type: 'ad_spend' as const, day, amount, product, note: '' }));
      const brought = await bring({ kind: 'expenses', rows: spending }, new Map(fresh.map(({ product }) => [simple(product), { id: product, name: null }])), () => undefined);
      if (brought.failure !== null) return brought.failure;
      for (const { test, until, ads } of whole) {
        const campaign = begun.find(({ id }) => id === test.id)?.campaign;
        const failure = await writeAds(test.id, ads.flatMap(({ number, spent, contacts }) => {
          const ad = campaign?.ads.find((one) => one.number === number);
          return ad === undefined ? [] : [{ ...ad, spent_minor: spent, contacts, counted_on: until }];
        }));
        if (failure !== null) return failure;
        const complete = [until, moveDay(today, -1), test.stopped_on ?? today].sort()[0] ?? until;
        const refused = complete >= test.started_on && complete > (test.complete_to ?? '') ? await change(test.id, { ads_complete_to: complete }) : null;
        if (refused !== null) return refused;
      }
      const [only, ...others] = new Set(tests.map(({ test }) => test.product));
      onDone({ saved: fresh.length, moved: updated, failure: null, ...(only !== undefined && others.length === 0 && { see: `/radar/${only}/results` }) });
      return null;
    });
  };

  const said = ({ spent, contacts }: { spent: number; contacts: number | null }, people: 'chats' | 'clicks') => (
    contacts === null ? `${pesos(spent, i18n)}.` : t(contacts === 1 ? `import.ads.said.${people}.one` : `import.ads.said.${people}`, { spent: pesos(spent, i18n), n: formatNumber(contacts, i18n) })
  );
  const hasNothing = fresh.length === 0 && updated === 0;
  return (
    <div className="board">
      <section className="card bleed c5">
        <DataNotice query={entries} />
        <h2>{t(hasNothing ? 'import.nothing' : 'import.ads.fresh')}</h2>
        {!hasNothing && <p className="hero num">{pesos(fresh.reduce((total, { amount }) => total + amount, 0), i18n)}</p>}
        <p>{hasNothing && days.length > 0 ? t('import.ads.nothing') : t('import.ads.of', { sum: pesos(sum, i18n) })}</p>
        {shown.length > 0 && (
          <table className="parts">
            <tbody>
              {shown.slice(-MOST_PROBLEMS).map(({ product, day, amount, state }) => (
                <tr key={`${product} ${day}`}>
                  <th scope="row">{dayName(day, locale)}{isOfMany && `: ${nameOf(product)}`}</th>
                  <td>{state === 'had' ? <span className="muted">{t('import.ads.had')}</span> : <span className="num">{pesos(amount, i18n)}</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {shown.length > MOST_PROBLEMS && <p>{t('import.problems.more', { n: shown.length - MOST_PROBLEMS })}</p>}
        {days.length > shown.length && <p className="muted small">{t('import.ads.today')}</p>}
        {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        <div className="actions">
          {!hasNothing && <button type="button" className="btn primary" aria-disabled={busy} onClick={go}>{fresh.length > 0 ? t(`import.ads.bring.${plural(fresh.length)}`, { n: fresh.length }) : t(`import.ads.update.${plural(updated)}`, { n: updated })}</button>}
          <button type="button" className="btn quiet" aria-disabled={busy} onClick={() => { if (!busy) onLeave(); }}>{t('import.none')}</button>
        </div>
      </section>
      {tests.length + unknown.length > 0 && (
        <section className="card c7">
          <h2>{t('import.ads.title')}</h2>
          <ul className="list">
            {tests.flatMap(({ test, ads }) => ads.map((ad) => {
              const { campaign } = begun.find(({ id }) => id === test.id) ?? {};
              const angle = campaign?.ads.find(({ number }) => number === ad.number)?.angle;
              return (
                <li key={`${test.id} ${String(ad.number)}`}>
                  <div className="row"><h3>{adName(test.name, ad.number)}</h3>{angle !== undefined && <span className="chip"><Icon name="check" />{t(`camp.angle.${angle}`)}</span>}</div>
                  <p>{said(ad, campaign?.channel === 'shop' ? 'clicks' : 'chats')}</p>
                </li>
              );
            }))}
            {unknown.slice(0, MOST_PROBLEMS).map(({ key, name, spent }) => (
              <li key={key}>
                <div className="row"><h3>{name}</h3><span className="chip"><Icon name="ask" />{t('import.ads.unknown')}</span></div>
                <p>{pesos(spent, i18n)}.</p>
                <label className="field">
                  <span>{t('import.ads.whose')}</span>
                  <select aria-label={`${t('import.ads.whose')}: ${name}`} value={picks.get(key) ?? ''} onChange={({ target }) => {
                    const next = new Map(picks);
                    if (target.value === '') next.delete(key); else next.set(key, target.value);
                    setPicks(next);
                  }}>
                    <option value="">{t('import.ads.leave')}</option>
                    {products.map(({ id, name: called }) => <option key={id} value={id}>{called}</option>)}
                  </select>
                </label>
              </li>
            ))}
          </ul>
          {unknown.length > MOST_PROBLEMS && <p>{t('import.problems.more', { n: unknown.length - MOST_PROBLEMS })}</p>}
          {tests.map(({ test, state, asks }) => (
            <div key={test.id}>
              {state === 'short' && <p>{t('import.ads.short', { from: dayName(from, locale), start: dayName(test.started_on, locale) })}</p>}
              {state === 'older' && <p>{t('import.ads.older')}</p>}
              {asks && (
                <Ask question={t('import.ads.before', { from: dayName(from, locale) })} options={[['no', 'import.ads.before.no'], ['yes', 'import.ads.before.yes']]} chosen={sure.has(test.id) ? 'no' : 'yes'}
                  onPick={(answer) => { const next = new Set(sure); if (answer === 'no') next.add(test.id); else next.delete(test.id); setSure(next); }} />
              )}
            </div>
          ))}
        </section>
      )}
      {problems.length > 0 && <section className="card c7"><h2>{t(`import.problems.${plural(problems.length)}`, { n: problems.length })}</h2><Problems problems={problems} /></section>}
    </div>
  );
}
