import { useId, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { OutLink } from '../ui/OutLink.tsx';
import { Sheet } from '../ui/Sheet.tsx';
import { supplierLinks, whatsappLink } from './links.ts';
import type { Check } from './useChecks.ts';
import { HERE, inSentence } from './words.ts';

/** What to ask a supplier, already written. The person decides who gets it, and sends it. */
export function MessageSheet({ check, onClose }: { check: Check; onClose: () => void }) {
  const i18n = useI18n();
  const { t } = i18n;
  const id = useId();
  const questions = [t('msg.price'), t('msg.shipping'), t('msg.back'), t('msg.days'), t('msg.damaged'), ...(check.answers.permit === 'no' ? [] : [t('msg.permit')])];
  const [text, setText] = useState(`${t('msg.hello', { name: check.name, country: inSentence(HERE, i18n) })}\n\n${questions.map((question, index) => `${String(index + 1)}. ${question}`).join('\n')}\n\n${t('msg.thanks')}`);
  const [copied, setCopied] = useState<boolean | null>(null);
  const suppliers = supplierLinks(check);
  return (
    <Sheet title={t('msg.title')} onClose={onClose}>
      <div className="field">
        <label htmlFor={id}>{t('msg.edit')}</label>
        <textarea id={id} rows={14} value={text} onChange={({ target }) => {
          setText(target.value);
          setCopied(null);
        }} />
      </div>
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => { navigator.clipboard.writeText(text).then(() => { setCopied(true); }, () => { setCopied(false); }); }}>{t('msg.copy')}</button>
        <OutLink to={whatsappLink(text)}>{t('msg.whatsapp')}</OutLink>
      </div>
      {copied === true && <p role="status">{t('msg.copied')}</p>}
      {copied === false && <p className="neg" role="alert">{t('msg.copy.failed')}</p>}
      <p className="muted small">{t('msg.nothing')}</p>
      <h3>{t('msg.who')}</h3>
      <p>{t('msg.search')}</p>
      <div className="actions">
        <OutLink to={suppliers.aliexpress}>AliExpress</OutLink>
        <OutLink to={suppliers.alibaba}>Alibaba</OutLink>
        <OutLink to={suppliers.google}>Google</OutLink>
      </div>
    </Sheet>
  );
}
