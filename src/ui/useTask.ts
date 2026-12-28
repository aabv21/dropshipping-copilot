import { useState } from 'react';

/** Something that takes a moment and may fail: one at a time, with its error at hand. */
export function useTask<E extends string>() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<E | null>(null);
  const run = async (task: () => Promise<E | null>) => {
    if (busy) return;
    setBusy(true);
    // Cleared first, so the same failure twice is announced twice.
    setError(null);
    setError(await task());
    setBusy(false);
  };
  return { busy, error, run };
}
