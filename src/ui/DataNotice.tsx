import { onlineManager, type UseQueryResult } from '@tanstack/react-query';
import { useSyncExternalStore } from 'react';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { useI18n } from '../i18n/index.ts';

/** Says how old the data on screen is when it can't be renewed, or why there is none. Nothing to say otherwise. */
export function DataNotice({ query }: { query: UseQueryResult }) {
  const { locale, t } = useI18n();
  const offline = !useSyncExternalStore((changed) => onlineManager.subscribe(changed), () => onlineManager.isOnline());
  if (!offline && !query.isError) return null;

  const when = new Intl.DateTimeFormat(REGION[locale], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const text = query.data === undefined ? t(offline ? 'offline.empty' : 'load.failed') : t('offline.since', { when: when.format(query.dataUpdatedAt) });
  return <p className="notice" role="status">{text}</p>;
}
