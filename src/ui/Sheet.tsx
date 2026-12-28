import { type ReactNode, useId, useLayoutEffect, useRef } from 'react';

import { useI18n } from '../i18n/index.ts';

/** A panel over the page. The browser keeps the focus inside, closes it with Escape and gives the focus back. */
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useI18n();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  // Before React takes the panel off the page: closing it is what gives the focus back.
  useLayoutEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { element?.close(); };
  }, []);

  // The browser says it closed a moment later. By then the panel may be gone because the person moved on, and there is nothing to close.
  return (
    <dialog ref={dialog} className="sheet" aria-labelledby={id} onClose={(event) => { if (!event.currentTarget.open && dialog.current !== null) onClose(); }}>
      <div className="row">
        <h2 id={id}>{title}</h2>
        <button type="button" className="btn quiet" onClick={() => { dialog.current?.close(); }}>{t('form.close')}</button>
      </div>
      {children}
    </dialog>
  );
}
