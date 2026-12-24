import { type ComponentProps, useId } from 'react';

/** A labelled list of options. Its error is announced when it appears, as in `Field`. */
export function Select({ label, error = null, ...select }: { label: string; error?: string | null } & ComponentProps<'select'>) {
  const id = useId();
  return (
    <div className={`field ${error === null ? '' : 'bad'}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} aria-invalid={error !== null} aria-describedby={error === null ? undefined : `${id}-error`} {...select} />
      {error !== null && <p className="neg" id={`${id}-error`} role="alert">{error}</p>}
    </div>
  );
}
