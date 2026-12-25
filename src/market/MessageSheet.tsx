import { useId, useState } from 'react';

import { useI18n } from '../i18n/index.ts';
import { Copy } from '../ui/Copy.tsx';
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
  const suppliers = supplierLinks(check);
  return (
    <Sheet title={t('msg.title')} onClose={onClose}>
      <div className="field">
        <label htmlFor={id}>{t('msg.edit')}</label>
        <textarea id={id} rows={14} value={text} onChange={({ target }) => { setText(target.value); }} />
      </div>
      <div className="actions">
        <Copy text={text} primary>{t('msg.copy')}</Copy>
        <OutLink to={whatsappLink(text)}>{t('msg.whatsapp')}</OutLink>
      </div>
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
