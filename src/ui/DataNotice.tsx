import { onlineManager, type UseQueryResult } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { useI18n } from '../i18n/index.ts';

/** On a wifi with no way out nothing fails for a long while: after this, what is on screen counts as old. */
const SLOW_MS = 4_000;

/** Says how old the data on screen is when it can't be renewed, or why there is none. Nothing to say otherwise. */
export function DataNotice({ query }: { query: UseQueryResult }) {
  const { locale, t } = useI18n();
  const offline = !useSyncExternalStore((changed) => onlineManager.subscribe(changed), () => onlineManager.isOnline());
  const { isFetching } = query;
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!isFetching) return undefined;
    const timer = setTimeout(() => { setSlow(true); }, SLOW_MS);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [isFetching]);
  if (!offline && !query.isError && !slow) return null;

  const when = new Intl.DateTimeFormat(REGION[locale], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  const text = query.data === undefined ? t(offline ? 'offline.empty' : 'load.failed') : t(offline ? 'offline.since' : 'load.since', { when: when.format(query.dataUpdatedAt) });
  return <p className="notice" role="status">{text}</p>;
}
