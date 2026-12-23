import type { AuthErrorKey } from '../auth/emailAuth.ts';
import { useI18n } from '../i18n/index.ts';
import { useTask } from '../ui/useTask.ts';
import { downloadMyData } from './accountApi.ts';

export function ExportButton({ label }: { label: string }) {
  const { t } = useI18n();
  const { busy, error, run } = useTask<AuthErrorKey>();
  return (
    <>
      <div className="actions"><button type="button" className="btn" aria-disabled={busy} onClick={() => { void run(downloadMyData); }}>{label}</button></div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
    </>
  );
}
