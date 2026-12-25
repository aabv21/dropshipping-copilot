import { useState } from 'react';
import { Link } from 'react-router';

import type { Verdict } from '../../supabase/functions/_shared/decision/verdict.ts';
import { dayName, dayOf, moveDay } from '../i18n/dates.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { CheckForm, type Problem } from '../market/CheckForm.tsx';
import { type Check, useChecks } from '../market/useChecks.ts';
import { pesos } from '../market/words.ts';
import { useSure } from '../trials/Sure.tsx';
import { useTests, useWriteTest } from '../trials/useTests.ts';
import { Field } from '../ui/Field.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import type { ShownAd } from './useCampaign.ts';

/** The person said that the ads are published: their test begins, with the limit they chose and with the ads as they are now. */
export function BeganSheet({ id, check, verdict, ads, limit, daily, saveAds, onDone, onClose }: {
  id: string; check: Check; verdict: Verdict; ads: readonly ShownAd[]; limit: number; daily: number;
  saveAds: (ads: readonly ShownAd[]) => Promise<MessageKey | null>; onDone: () => void; onClose: () => void;
}) {
  const i18n = useI18n();
  const { locale, t } = i18n;
  const { start } = useWriteTest();
  const { data: tests = [] } = useTests();
  const { data: checks = [] } = useChecks();
  const today = dayOf(new Date());
  const [day, setDay] = useState(today);
  const { advice, unsure } = useSure(check, verdict);

  // The day of the test before may be shared, but two can't begin on the same one: nobody could tell whose an order is.
  const before = tests.find(({ product_id }) => product_id === check.id);
  const since = before?.stopped_on == null ? '2000-01-01' : before.stopped_on === before.started_on ? moveDay(before.stopped_on, 1) : before.stopped_on;
  const others = tests.filter(({ product_id, stopped_on }) => stopped_on === null && product_id !== check.id).flatMap(({ product_id }) => checks.find((one) => one.id === product_id)?.name ?? []);
  const wrong = (): Problem => {
    if (day === '' || day > today) return { field: 'day', text: t('form.day.wrong') };
    return day < since ? { field: 'day', text: t('camp.began.since', { day: dayName(since, locale) }) } : unsure;
  };
  return (
    <Sheet title={t('start.do')} onClose={onClose}>
      <p>{t('camp.began.what')}</p>
      {others.length > 0 && <p>{t('camp.began.others', { names: new Intl.ListFormat(locale).format(others) })}</p>}
      <CheckForm problem={wrong} onDone={onDone}
        // The ads first, all three: from here on they are what was published, whatever the answers or the price say later.
        save={async () => await saveAds(ads) ?? await start({ id, product_id: check.id, loss_limit: limit, daily, started_on: day }, check, verdict)}
        buttons={(busy) => (
          <>
            <button type="submit" className="btn primary" aria-disabled={busy}>{t('start.do')}</button>
            <Link className="btn quiet" to="?step=3" replace>{t('camp.began.limit')}</Link>
          </>
        )}>
        {(errorOf) => (
          <>
            {advice}
            <Field label={t('camp.began')} name="day" type="date" min={since} max={today} value={day} error={errorOf('day')} onChange={({ target }) => { setDay(target.value); }} />
            <table className="parts">
              <tbody>
                <tr><th scope="row">{t('camp.began.most')}</th><td className="num">{pesos(limit, i18n)}</td></tr>
                <tr><th scope="row">{t('camp.began.daily')}</th><td className="num">{pesos(daily, i18n)}</td></tr>
                <tr><th scope="row">{t('camp.began.ads')}</th><td className="num">{ads.filter(({ used }) => used).length}</td></tr>
              </tbody>
            </table>
          </>
        )}
      </CheckForm>
    </Sheet>
  );
}
