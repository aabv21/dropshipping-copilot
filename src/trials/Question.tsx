import type { ReactNode } from 'react';

import { focusHere } from '../ui/focusHere.ts';
import { Icon, type IconName } from '../ui/Icon.tsx';

/** A question and its answer in a word, first on the page. `moved` when it takes the place of what the person was using: the focus goes to it. */
export function Question({ title, icon, word, tone = '', moved, wide = 'c5', children }: { title: string; icon: IconName; word: string; tone?: 'pos' | 'neg' | ''; moved: boolean; wide?: 'c5' | 'c7'; children: ReactNode }) {
  return (
    <section className={`card bleed ${wide}`}>
      <h2 ref={moved ? focusHere : undefined} tabIndex={-1}>{title}</h2>
      <p className={`hero answer ${tone}`}><Icon name={icon} />{word}</p>
      {children}
    </section>
  );
}
