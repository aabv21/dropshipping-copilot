import { type ReactNode, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Icon } from './Icon.tsx';

/** Copies a text and says whether it did. With no words of its own, the button is only the drawing and `label` is what is read out. */
export function Copy({ text, label, primary = false, onRefused, children }: { text: string; label?: string; primary?: boolean; /** The browser didn't let it. */ onRefused?: () => void; children?: ReactNode }) {
  const { t } = useI18n();
  // What was copied, or what couldn't be: when the text changes, neither is true any longer.
  const [last, setLast] = useState<{ text: string; done: boolean } | null>(null);
  const done = last?.text === text ? last.done : null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setLast({ text, done: true });
    } catch {
      setLast({ text, done: false });
      onRefused?.();
    }
  };
  return (
    <>
      <button type="button" className={`btn ${primary ? 'primary' : ''}`} aria-label={label} onClick={() => { void copy(); }}><Icon name={done === true ? 'check' : 'copy'} />{children}</button>
      {done === true && <span className="muted small" role="status">{t('msg.copied')}</span>}
      {done === false && <span className="neg" role="alert">{t('msg.copy.failed')}</span>}
    </>
  );
}
