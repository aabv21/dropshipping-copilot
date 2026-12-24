import { useEffect, useRef, useState } from 'react';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import type { Locale } from '../i18n/index.ts';

/** `none`: the app can't listen in this browser. The last three are why it isn't listening after being asked to. */
export type EarState = 'none' | 'ready' | 'listening' | 'denied' | 'offline' | 'unheard';

/** What the app uses of the browser's recognizer, which TypeScript doesn't know. */
interface Recognizer {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onstart: () => void;
  onend: () => void;
  onresult: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
  onerror: (event: { error: string }) => void;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

/** An app installed on an iPhone has it, and it fails: only there `standalone` is true. */
function recognizer(): (new () => Recognizer) | undefined {
  if (Reflect.get(navigator, 'standalone') === true) return undefined;
  return (Reflect.get(window, 'SpeechRecognition') ?? Reflect.get(window, 'webkitSpeechRecognition')) as (new () => Recognizer) | undefined;
}

/** Some browsers have it and never answer. Long enough for one that asks for permission first. */
const PATIENCE_MS = 4_000;
const WHY = new Map<string, EarState>([['not-allowed', 'denied'], ['service-not-allowed', 'none'], ['network', 'offline'], ['aborted', 'ready']]);

/** Each piece follows the one before, except in the phones where each one repeats all the others. */
const joined = (pieces: readonly string[]) => pieces.reduce((all, piece) => (piece.toLowerCase().startsWith(all.toLowerCase()) ? piece : `${all} ${piece}`), '');

/** Turns the voice into text with what the browser has. `onText` gets all that was heard since `start`, each time there is more. */
export function useDictation(locale: Locale, onText: (heard: string) => void): { state: EarState; start: () => void; stop: () => void; cancel: () => void } {
  const [state, setState] = useState<EarState>(() => (recognizer() === undefined ? 'none' : 'ready'));
  const ear = useRef<Recognizer>(undefined);

  const cancel = () => {
    const now = ear.current;
    if (now === undefined) return;
    now.onresult = () => undefined;
    now.abort();
  };
  useEffect(() => cancel, []);

  return {
    state,
    start: () => {
      const Browser = recognizer();
      if (Browser === undefined || state === 'listening') return;
      cancel();
      const now = new Browser();
      let ended: EarState = 'ready';
      Object.assign(now, { lang: REGION[locale], continuous: true, interimResults: true });
      // Not before: until then the browser may be asking for permission.
      const silence = setTimeout(() => { if (ear.current === now) setState('unheard'); }, PATIENCE_MS);
      now.onstart = () => { clearTimeout(silence); setState('listening'); };
      now.onresult = ({ results }) => { onText(joined(Array.from(results, (result) => (result[0]?.transcript ?? '').trim()))); };
      now.onerror = ({ error }) => { ended = WHY.get(error) ?? 'unheard'; };
      now.onend = () => {
        clearTimeout(silence);
        // Not the end of one that was given up on.
        if (ear.current !== now) return;
        ear.current = undefined;
        setState(ended);
      };
      ear.current = now;
      now.start();
    },
    /** What it heard last still arrives. */
    stop: () => { ear.current?.stop(); },
    /** Nothing else arrives. */
    cancel,
  };
}
