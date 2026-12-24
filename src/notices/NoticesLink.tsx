import { Link } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import { useNotices } from './useNotices.ts';

/** The way to the notices, with how many are new. */
export function NoticesLink() {
  const { t } = useI18n();
  const fresh = (useNotices().data ?? []).filter(({ seen_at }) => seen_at === null).length;
  return (
    <Link className="btn" to="/notices">
      <Icon name="bell" />{t('notices.title')}
      {fresh > 0 && <>{' '}<span className="count num">{fresh} <span className="hidden">{t(fresh === 1 ? 'notices.new.one' : 'notices.new.other')}</span></span></>}
    </Link>
  );
}
