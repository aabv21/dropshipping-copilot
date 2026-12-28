import { useEffect, useEffectEvent } from 'react';
import { useBlocker } from 'react-router';

import type { MessageKey } from '../i18n/index.ts';
import { useTask } from '../ui/useTask.ts';

/** Saves what was typed when the person goes anywhere else in the app, whichever way they take. If it can't, they stay and are told, and the next time they leave. */
export function useLeaving(isUnsaved: boolean, save: () => Promise<MessageKey | null>) {
  const { busy, error, run } = useTask<MessageKey>();
  const blocker = useBlocker(isUnsaved);
  const leave = useEffectEvent(() => {
    void run(async () => {
      const failure = await save();
      if (failure === null || error !== null) blocker.proceed?.();
      else blocker.reset?.();
      return failure;
    });
  });
  const isLeaving = blocker.state === 'blocked';
  useEffect(() => {
    if (isLeaving) leave();
  }, [isLeaving]);
  return { busy, error };
}
