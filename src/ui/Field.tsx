import { type ComponentProps, type ReactNode, useId } from 'react';

/** A labelled input. Its error is announced when it appears, and read with the hint on reaching the field. */
export function Field({ label, error = null, hint = null, className = '', ...input }: { label: string; error?: string | null; hint?: ReactNode } & ComponentProps<'input'>) {
  const id = useId();
  const described = [error !== null && `${id}-error`, hint !== null && `${id}-hint`].filter((part) => part !== false).join(' ');
  return (
    <div className={`field ${error === null ? '' : 'bad'} ${className}`}>
      <label htmlFor={id}>{label}</label>
      <input id={id} aria-invalid={error !== null} aria-describedby={described === '' ? undefined : described} {...input} />
      {error !== null && <p className="neg" id={`${id}-error`} role="alert">{error}</p>}
      {hint !== null && <p className="tag" id={`${id}-hint`}>{hint}</p>}
    </div>
  );
}
