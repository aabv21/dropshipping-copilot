import { Link } from 'react-router';

import { testsAvailable } from '../../supabase/functions/_shared/budget.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { useI18n } from '../i18n/index.ts';
import { type Profile, useProfile } from '../profile/useProfile.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Icon } from '../ui/Icon.tsx';

function BudgetCard({ profile }: { profile: Profile }) {
  const { locale, t } = useI18n();
  const { monthly_test_budget: monthly, max_loss_per_test: loss } = profile;
  const pesos = (minor: number) => formatMoney({ minor, currency: 'COP' }, locale);
  // NOTE: nothing is spent or running until the ledger and the tests exist; both come from them then.
  const tests = monthly === null || loss === null ? 0 : testsAvailable({ monthly, spentThisMonth: 0, unspentRunning: 0, maxLossPerTest: loss });

  return (
    <section className="card c5">
      <h2>{t('budget.title')}</h2>
      {monthly === null || loss === null ? (
        <p>{t('budget.missing')}</p>
      ) : (
        <>
          <p>
            {tests === 0 ? t('budget.none') : <>{t('budget.fits')} <strong>{t(tests === 1 ? 'budget.test.one' : 'budget.test.other', { n: tests })}</strong>.</>}
          </p>
          <p className="muted small">{t('budget.detail', { monthly: pesos(monthly), loss: pesos(loss) })}</p>
        </>
      )}
      <div className="actions">
        <Link className="btn" to="/more?open=budget">{t(monthly === null ? 'budget.set' : 'budget.edit')}</Link>
      </div>
    </section>
  );
}

export function HomeScreen() {
  const { t } = useI18n();
  const query = useProfile();

  return (
    <>
      <h1>{t('home.title')}</h1>
      <DataNotice query={query} />
      <section className="card bleed c7">
        <h2 className="lead">{t('empty.title')}</h2>
        <p>{t('empty.text')}</p>
        <ol className="steps">
          <li><strong>{t('empty.1')}</strong><p className="muted">{t('empty.1.text')}</p></li>
          <li><strong>{t('empty.2')}</strong><p className="muted">{t('empty.2.text')}</p></li>
          <li><strong>{t('empty.3')}</strong><p className="muted">{t('empty.3.text')}</p></li>
        </ol>
        <div className="actions">
          <Link className="btn primary" to="/camera"><Icon name="camera" />{t('empty.check')}</Link>
          <Link className="btn" to="/ledger?open=new">{t('empty.log')}</Link>
        </div>
      </section>
      {query.data !== undefined && <BudgetCard profile={query.data} />}
    </>
  );
}
