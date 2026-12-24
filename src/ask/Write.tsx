import { type RefObject, useRef, useState } from 'react';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { VOICE_KEY } from '../lib/offlineCache.ts';
import { Icon } from '../ui/Icon.tsx';
import { MicButton } from './MicButton.tsx';
import type { EarState } from './useDictation.ts';

const HINT = { listening: 'talk.ear.stop', denied: 'talk.ear.denied', offline: 'talk.ear.offline', unheard: 'talk.ear.unheard' } as const satisfies Partial<Record<EarState, MessageKey>>;

/** Where a question is written, or said. What is heard stays in the box: only the person sends it. */
export function Write({ box, value, max, ear, isReading, onChange, onSend, onSpeak, onStop, onQuiet }: {
  box: RefObject<HTMLInputElement | null>; value: string; max: number; ear: EarState; isReading: boolean;
  onChange: (text: string) => void; onSend: () => void; onSpeak: () => void; onStop: () => void; onQuiet: () => void;
}) {
  const { t } = useI18n();
  const mic = useRef<HTMLButtonElement>(null);
  const [isTelling, setIsTelling] = useState(false);
  const [isPhone] = useState(() => matchMedia('(pointer: coarse)').matches);
  // The voice may go to whoever made the browser. That is said before it does, once.
  const speak = () => { if (localStorage.getItem(VOICE_KEY) === null) setIsTelling(true); else onSpeak(); };
  const begin = () => {
    localStorage.setItem(VOICE_KEY, '1');
    setIsTelling(false);
    // The button that was pressed is gone.
    mic.current?.focus();
    onSpeak();
  };
  const hint = ear === 'none' ? isPhone && 'talk.ear.keyboard' : ear !== 'ready' && HINT[ear];
  return (
    <form className="write" onSubmit={(event) => { event.preventDefault(); onSend(); }}>
      {isReading && <button type="button" className="btn quiet" onClick={onQuiet}><Icon name="sound" />{t('talk.quiet')}</button>}
      <div>
        <input ref={box} aria-label={t('talk.yours')} placeholder={t('talk.write')} value={value} maxLength={max} autoComplete="off" enterKeyHint="send" onChange={({ target }) => { onChange(target.value); }} />
        {ear !== 'none' && <MicButton ref={mic} isOn={ear === 'listening'} onStart={speak} onStop={onStop} />}
        <button type="submit" className="btn primary"><Icon name="send" /><span className="hidden">{t('talk.open')}</span></button>
      </div>
      <div className="small" aria-live="polite">
        {isTelling ? <p>{t('talk.told')}</p> : hint !== false && <p className="muted">{t(hint)}</p>}
      </div>
      {isTelling && <button type="button" className="btn" onClick={begin}>{t('talk.told.go')}</button>}
    </form>
  );
}
