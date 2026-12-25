import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);
// How long a test waits for something to appear. With every check running at once, a list of 250 rows can take more than the second there is by default.
configure({ asyncUtilTimeout: 3_000 });

// jsdom has no layout, so nothing scrolls.
window.scrollTo = () => undefined;
Element.prototype.scrollIntoView = () => undefined;
Element.prototype.setPointerCapture = () => undefined;
// A computer, unless a test says otherwise.
window.matchMedia = () => ({ matches: false }) as MediaQueryList;

// Nor does it have modal panels: enough of one to open it and close it. The real one is checked in a browser.
HTMLDialogElement.prototype.showModal = function showModal() { this.open = true; };
HTMLDialogElement.prototype.close = function close() {
  if (!this.open) return;
  this.open = false;
  this.dispatchEvent(new Event('close'));
};
