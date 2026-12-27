import { Link } from 'react-router';

import { ExportButton } from '../account/ExportButton.tsx';
import { useI18n } from '../i18n/index.ts';
import { PrivacyText } from './PrivacyText.tsx';
import { PublicPage } from './PublicPage.tsx';

const TERMS = { to: '/terms', name: 'terms.title' } as const;

export function PrivacyScreen() {
  const { t } = useI18n();
  return (
    <PublicPage title="privacy.title" isInside other={TERMS}>
      <PrivacyText>
        <ExportButton label={t('account.export')} />
        <div className="actions"><Link className="btn danger" to="/more?open=delete">{t('account.delete')}</Link></div>
      </PrivacyText>
    </PublicPage>
  );
}

/** The same page for someone who hasn't come in. */
export const PrivacyDoor = () => <PublicPage title="privacy.title" isInside={false} other={TERMS}><PrivacyText /></PublicPage>;
