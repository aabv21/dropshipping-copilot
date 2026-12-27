import { Link, useNavigate } from 'react-router';

import { useSession } from '../auth/AuthProvider.tsx';
import type { AuthErrorKey } from '../auth/emailAuth.ts';
import { useI18n } from '../i18n/index.ts';
import { useTask } from '../ui/useTask.ts';
import { ExportButton } from './ExportButton.tsx';

export function AccountCard() {
  const { t } = useI18n();
  const { email, signOut } = useSession();
  const navigate = useNavigate();
  const { busy, error, run } = useTask<AuthErrorKey>();
  const leave = (everywhere: boolean) => run(async () => {
    const failure = await signOut(everywhere);
    // Whoever comes in next starts at the beginning, not here.
    if (failure === null) await navigate('/', { replace: true });
    return failure;
  });

  return (
    <section className="card account">
      <h2>{t('account.title')}</h2>
      <p className="long">{t('account.as')} <strong>{email}</strong></p>
      <ul className="list">
        <li><div className="actions"><Link className="btn" to="/more/plan">{t('plan.title')}</Link><Link className="btn" to="/privacy">{t('privacy.title')}</Link><Link className="btn" to="/terms">{t('terms.title')}</Link></div></li>
        <li><p>{t('account.export.what')}</p><ExportButton label={t('account.export')} /></li>
        <li>
          <div className="actions">
            <button type="button" className="btn" aria-disabled={busy} onClick={() => { void leave(false); }}>{t('account.out')}</button>
            <button type="button" className="btn" aria-disabled={busy} onClick={() => { void leave(true); }}>{t('account.out.all')}</button>
          </div>
          {error !== null && <p className="neg" role="alert">{t(error)}</p>}
        </li>
        <li><div className="actions"><Link className="btn danger" to="?open=delete" preventScrollReset>{t('account.delete')}</Link></div></li>
      </ul>
    </section>
  );
}
