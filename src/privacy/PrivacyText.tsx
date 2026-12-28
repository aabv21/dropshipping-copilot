import type { ReactNode } from 'react';

import { useI18n } from '../i18n/index.ts';

const BEFORE = ['kept', 'seen', 'where', 'shop', 'meta', 'assistant', 'long'] as const;

/** What happens with a person's data. `children` is what they can do about it from here.
 * NOTE: the owner has to review this wording before the app is published (docs/owner-runbook.md). */
export function PrivacyText({ children }: { children?: ReactNode }) {
  const { t } = useI18n();
  const contact = import.meta.env['VITE_CONTACT_EMAIL'] as string | undefined;
  return (
    <section className="card bleed">
      <div className="said text">
        {BEFORE.map((part) => <div key={part}><h2>{t(`privacy.${part}`)}</h2><p>{t(`privacy.${part}.text`)}</p></div>)}
        <h2>{t('privacy.can')}</h2>
        <p>{t('privacy.can.text')}</p>
        <p>{t('privacy.law')}</p>
        {children}
        {contact !== undefined && contact !== '' && <><h2>{t('privacy.contact')}</h2><p><a href={`mailto:${contact}`}>{contact}</a></p></>}
        <h2>{t('privacy.promise')}</h2>
        <p>{t('privacy.promise.text')}</p>
      </div>
    </section>
  );
}
