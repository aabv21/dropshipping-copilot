import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';

/** A page that can be read without coming in, and the way to the other one. Before coming in, the routes of the app aren't there: its links load the page. */
export function PublicPage({ title, isInside, other, children }: { title: MessageKey; isInside: boolean; other: { to: string; name: MessageKey }; children: ReactNode }) {
  const { t } = useI18n();
  const page = (
    <>
      <nav aria-label={isInside ? t('nav.more') : 'Dropshipping Copilot'}>
        {isInside ? <Link className="btn quiet" to="/more"><Icon name="back" />{t('more.back')}</Link> : <a className="btn quiet" href="/"><Icon name="back" />{t('privacy.back')}</a>}
      </nav>
      <h1>{t(title)}</h1>
      {children}
      <div className="actions">{isInside ? <Link className="btn" to={other.to}>{t(other.name)}</Link> : <a className="btn" href={other.to}>{t(other.name)}</a>}</div>
    </>
  );
  return isInside ? page : <div className="app"><main className="main">{page}</main></div>;
}
