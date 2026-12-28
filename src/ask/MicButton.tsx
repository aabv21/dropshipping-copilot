import { type Ref, useRef } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';

/** Longer than this is holding it. A short touch leaves it on until the next one: not everyone can hold a button. */
const HOLD_MS = 500;

export function MicButton({ ref, isOn, onStart, onStop }: { ref: Ref<HTMLButtonElement>; isOn: boolean; onStart: () => void; onStop: () => void }) {
  const { t } = useI18n();
  const since = useRef<number>(undefined);
  const letGo = () => {
    if (since.current !== undefined && Date.now() - since.current > HOLD_MS) onStop();
    since.current = undefined;
  };
  return (
    <button
      ref={ref} type="button" className={`btn mic ${isOn ? 'on' : ''}`} aria-pressed={isOn}
      onPointerDown={({ button, currentTarget, pointerId }) => {
        if (button !== 0) return;
        if (isOn) { onStop(); return; }
        // So that letting go of a mouse somewhere else counts too.
        currentTarget.setPointerCapture(pointerId);
        since.current = Date.now();
        onStart();
      }}
      onPointerUp={letGo} onPointerCancel={letGo}
      // On a phone, holding a finger opens a menu.
      onContextMenu={(event) => { event.preventDefault(); }}
      // The finger and the mouse were already heard. This is the keyboard, or a screen reader.
      onClick={({ detail }) => { if (detail === 0) (isOn ? onStop : onStart)(); }}
    >
      <Icon name="mic" /><span className="hidden">{t('talk.speak')}</span>
    </button>
  );
}
