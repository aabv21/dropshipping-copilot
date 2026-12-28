import { useEffect, useState } from 'react';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { useI18n } from '../i18n/index.ts';
import { READ_KEY } from '../lib/offlineCache.ts';

export const canReadAloud = () => 'speechSynthesis' in window;

/** A voice reads «$» as dollars, and the answers are in pesos. */
const spoken = (line: string) => line.replace(/(?:\$|COP)\s?([\d.,]*\d)/g, '$1 pesos');

/** Reads with the voice of the device: `say` by itself, only for who asked for it in Más, and `read` when a button is pressed. */
export function useReadAloud(): { isReading: boolean; say: (text: () => string) => void; read: (text: string) => void; stop: () => void } {
  const { locale } = useI18n();
  const [isReading, setIsReading] = useState(false);
  const stop = () => {
    if (canReadAloud()) speechSynthesis.cancel();
    setIsReading(false);
  };
  useEffect(() => () => { if (canReadAloud()) speechSynthesis.cancel(); }, []);
  const read = (text: string) => {
    stop();
    // Line by line: some browsers go quiet in the middle of a long text.
    const lines = text.split('\n').map((line) => line.trim()).filter((line) => line !== '');
    lines.forEach((line, index) => {
      const utterance = new SpeechSynthesisUtterance(spoken(line));
      utterance.lang = REGION[locale];
      if (index === lines.length - 1) utterance.onend = () => { setIsReading(false); };
      speechSynthesis.speak(utterance);
    });
    setIsReading(lines.length > 0);
  };
  return { isReading, stop, read, say: (text) => { if (canReadAloud() && localStorage.getItem(READ_KEY) !== null) read(text()); } };
}
