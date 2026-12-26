import { useEffect, useRef } from 'react';
import { Link } from 'react-router';

import { useI18n } from '../i18n/index.ts';
import { Icon } from './Icon.tsx';

/** The way back, what this is and, in a step, how far it goes. */
export function StepHead({ place, back, to, title, step = 0, turn = 0, of }: { /** The part of the app it is in. */ place: string; back: string; to: string; title: string; step?: number; /** Changes when the same step starts over. */ turn?: number; of: number }) {
  const { t } = useI18n();
  const heading = useRef<HTMLHeadingElement>(null);
  const at = `${String(step)} ${String(turn)}`;
  const shown = useRef(at);
  // Going from a step to another doesn't leave the page, so nothing else says that it changed.
  useEffect(() => {
    if (shown.current === at) return;
    shown.current = at;
    if (step > 0) heading.current?.focus();
  }, [at, step]);
  return (
    <>
      <nav aria-label={place}><Link className="btn quiet" to={to}><Icon name="back" />{back}</Link></nav>
      <header className="said">
        <h1 ref={heading} tabIndex={-1}>{title}</h1>
        {step > 0 && (
          <div className="progress">
            <p className="muted small" id="progress">{t('step.at', { n: step, total: of })}</p>
            <progress value={step} max={of} aria-labelledby="progress" />
          </div>
        )}
      </header>
    </>
  );
}
