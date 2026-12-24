import { useSyncExternalStore } from 'react';

/** A choice about how the app looks. It belongs to the device, and it is an attribute of the page that tokens.css reads. */
function look<const T extends string>(name: 'theme' | 'palette', options: readonly [T, ...T[]]) {
  const listeners = new Set<() => void>();
  const is = (text: string | null): text is T => options.some((option) => option === text);
  const stored = (): T => {
    const saved = localStorage.getItem(name);
    return is(saved) ? saved : options[0];
  };
  /** The first option sets nothing: it is how the page looks by itself. */
  const apply = (value: T) => {
    if (value === options[0]) document.documentElement.removeAttribute(`data-${name}`);
    else document.documentElement.setAttribute(`data-${name}`, value);
  };
  const subscribe = (changed: () => void) => {
    listeners.add(changed);
    return () => { listeners.delete(changed); };
  };
  return {
    options, is, stored, apply,
    set: (value: T) => {
      localStorage.setItem(name, value);
      apply(value);
      for (const changed of listeners) changed();
    },
    useValue: (): T => useSyncExternalStore(subscribe, stored),
  };
}

export const THEME = look('theme', ['system', 'light', 'dark']);
export const PALETTE = look('palette', ['blue', 'orange', 'teal', 'violet', 'pink']);
