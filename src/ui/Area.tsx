import { type ComponentProps, type ReactNode, useId } from 'react';

/** A labelled text of several lines. Its error is announced when it appears, and read with the hint on reaching it. */
export function Area({ label, error = null, hint = null, ...area }: { label: string; error?: string | null; hint?: ReactNode } & ComponentProps<'textarea'>) {
  const id = useId();
  const described = [error !== null && `${id}-error`, hint !== null && `${id}-hint`].filter((part) => part !== false).join(' ');
  return (
    <div className={`field ${error === null ? '' : 'bad'}`}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} aria-invalid={error !== null} aria-describedby={described === '' ? undefined : described} {...area} />
      {error !== null && <p className="neg" id={`${id}-error`} role="alert">{error}</p>}
      {hint !== null && <p className="tag" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
