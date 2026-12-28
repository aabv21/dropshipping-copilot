/** For the `ref` of what takes the place of a button that was just pressed: without it the focus is lost, and a keyboard or a screen reader starts the page over. */
export const focusHere = (element: HTMLElement | null) => { element?.focus(); };

/** The same, for what comes later: whoever is already writing stays there. */
export const focusUnlessWriting = (element: HTMLElement | null) => { if (document.activeElement?.matches('input, textarea, select') !== true) element?.focus(); };
