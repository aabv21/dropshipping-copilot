import { type ReactNode, useRef, useState } from 'react';

import { type MessageKey, useI18n } from '../i18n/index.ts';
import { Field } from '../ui/Field.tsx';
import { useTask } from '../ui/useTask.ts';
import { useWriteShop } from './useShop.ts';

/** The key of the shop, on its way to the database. It isn't shown again, and the browser is asked not to remember it. */
export function KeyForm({ onSaved, children }: { onSaved: () => void; children?: ReactNode }) {
  const { t } = useI18n();
  const { saveKey } = useWriteShop();
  const { busy, error, run } = useTask<MessageKey>();
  const [key, setKey] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const save = () => run(async () => {
    const failure = await saveKey(key);
    if (failure === null) onSaved();
    else form.current?.querySelector('input')?.focus();
    return failure;
  });
  return (
    <form ref={form} className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
      {/* Not a field for a password: the browser would offer to save it, and seeing it is how one knows that it is whole. */}
      <Field label={t('shop.key')} type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={key} error={error === null ? null : t(error)} hint={t('shop.key.hint')} onChange={({ target }) => { setKey(target.value); }} />
      <div className="actions"><button className="btn primary" aria-disabled={busy}>{t('shop.key.save')}</button>{children}</div>
    </form>
  );
}
