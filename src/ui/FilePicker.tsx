import type { ReactNode } from 'react';

import { focusHere } from './focusHere.ts';

/** Chooses a file from the device. Over an area, one can also be dropped on it. */
export function FilePicker({ className, accept, capture, isNext = false, onTake, children }: { className: string; accept: string; capture?: 'environment'; isNext?: boolean; onTake: (file: File) => void; children: ReactNode }) {
  return (
    <label className={className}>
      <input ref={isNext ? focusHere : undefined} type="file" accept={accept} capture={capture} onChange={({ target }) => {
        const file = target.files?.[0];
        if (file !== undefined) onTake(file);
        // Choosing the same one again counts too.
        target.value = '';
      }} />
      {children}
    </label>
  );
}
