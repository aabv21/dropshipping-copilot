import { Link } from 'react-router';

import { ExportButton } from '../account/ExportButton.tsx';
import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { PrivacyText } from './PrivacyText.tsx';

export function PrivacyScreen() {
  const { t } = useI18n();
  return (
    <>
      <nav aria-label={t('nav.more')}><Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link></nav>
      <h1>{t('privacy.title')}</h1>
      <PrivacyText>
        <ExportButton label={t('account.export')} />
        <div className="actions"><Link className="btn danger" to="/more?open=delete">{t('account.delete')}</Link></div>
      </PrivacyText>
    </>
  );
}

/** The same page for someone who hasn't come in. The routes of the app aren't there yet, so its links load the page. */
export function PrivacyDoor() {
  const { t } = useI18n();
  return (
    <div className="app">
      <main className="main">
        <nav aria-label="Dropshipping Copilot"><a className="btn quiet" href="/"><Icon name="back" />{t('privacy.back')}</a></nav>
        <h1>{t('privacy.title')}</h1>
        <PrivacyText />
      </main>
    </div>
  );
}
