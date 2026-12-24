import type { ReactNode } from 'react';

import { Icon } from './Icon.tsx';

/** A link to someone else's page, beside this one. That page isn't told where the person came from. */
export function OutLink({ to, quiet = false, children }: { to: string; quiet?: boolean; children: ReactNode }) {
  return <a className={`btn ${quiet ? 'quiet' : ''}`} href={to} target="_blank" rel="noreferrer">{children}<Icon name="out" /></a>;
}
