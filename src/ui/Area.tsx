import { type ComponentProps, useId } from 'react';

/** A labelled text of several lines. */
export function Area({ label, ...area }: { label: string } & ComponentProps<'textarea'>) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><textarea id={id} {...area} /></div>;
}
