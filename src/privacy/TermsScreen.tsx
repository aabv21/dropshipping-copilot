import { useI18n } from '../i18n/index.ts';
import { PublicPage } from './PublicPage.tsx';

const PARTS = ['what', 'yours', 'promise', 'assistant', 'not', 'price', 'data', 'end'] as const;

/** What the app is and isn't, and what each side can expect.
 * NOTE: the owner has to review this wording before the app is published (docs/owner-runbook.md). */
export function TermsScreen({ isInside }: { isInside: boolean }) {
  const { t } = useI18n();
  return (
    <PublicPage title="terms.title" isInside={isInside} other={{ to: '/privacy', name: 'privacy.title' }}>
      <section className="card bleed">
        <div className="said text">
          {PARTS.map((part) => <div key={part}><h2>{t(`terms.${part}`)}</h2><p>{t(`terms.${part}.text`)}</p></div>)}
        </div>
      </section>
    </PublicPage>
  );
}
