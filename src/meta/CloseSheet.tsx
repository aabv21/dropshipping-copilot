import { type MessageKey, useI18n } from '../i18n/index.ts';
import { Sheet } from '../ui/Sheet.tsx';
import { useTask } from '../ui/useTask.ts';
import { useWriteMeta } from './useMeta.ts';

const WHAT = ['meta.close.new', 'meta.close.stay', 'meta.close.key', 'meta.close.yours'] as const;

export function CloseSheet({ onClose }: { onClose: () => void }) {
  const { t } = useI18n();
  const { close } = useWriteMeta();
  const { busy, error, run } = useTask<MessageKey>();
  const end = () => run(async () => {
    const failure = await close();
    if (failure === null) onClose();
    return failure;
  });
  return (
    <Sheet title={t('meta.close.ask')} onClose={onClose}>
      <ul className="list">{WHAT.map((key) => <li key={key}><p>{t(key)}</p></li>)}</ul>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions">
        <button type="button" className="btn danger" aria-disabled={busy} onClick={() => { void end(); }}>{t('shop.close')}</button>
        <button type="button" className="btn" onClick={onClose}>{t('meta.close.keep')}</button>
      </div>
    </Sheet>
  );
}
