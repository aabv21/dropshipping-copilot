import { type SyntheticEvent, useState } from 'react';

import { NICHES } from '../../supabase/functions/_shared/niches.ts';
import { type MessageKey, useI18n } from '../i18n/index.ts';
import { Field } from '../ui/Field.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { Select } from '../ui/Select.tsx';
import { useTask } from '../ui/useTask.ts';
import { LANGUAGE, type Origin, ORIGINS, translateLink } from './links.ts';
import type { Described, Niche } from './useChecks.ts';
import { countryName, inSentence } from './words.ts';

/** What is known of it before asking. A kind that isn't known is for the person to choose. */
type Known = Pick<Described, 'name' | 'nameThere'> & { niche: Niche | null; origin?: Origin };

/** What the searches need to know about a product: its names, its kind and the country to compare with. What the person writes wins over `now`. */
export function DescribeForm({ now, submit, onSave }: { now?: Known | undefined; submit: MessageKey; onSave: (described: Described) => Promise<MessageKey | null> }) {
  const i18n = useI18n();
  const { t } = i18n;
  const { busy, error, run } = useTask<MessageKey>();
  const saved = { name: now?.name ?? '', there: now?.nameThere ?? '', niche: now?.niche ?? '', origin: now?.origin ?? ORIGINS[0] };
  const [changed, setChanged] = useState<Partial<typeof saved>>({});
  const origin = changed.origin ?? saved.origin;
  // A name in English isn't one in Portuguese.
  const typed = { ...saved, there: LANGUAGE[origin] === LANGUAGE[saved.origin] ? saved.there : '', ...changed };
  const [problem, setProblem] = useState<'name' | 'there' | 'niche' | null>(null);
  const change = (part: typeof changed) => { setChanged({ ...changed, ...part }); setProblem(null); };
  const [name, there] = [typed.name.trim(), typed.there.trim()];
  const language = LANGUAGE[typed.origin];

  const save = (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    const found = name === '' ? 'name' : language !== null && there === '' ? 'there' : typed.niche === '' ? 'niche' : null;
    setProblem(found);
    if (found === null) {
      void run(() => onSave({ name, nameThere: language === null ? null : there, niche: typed.niche as Niche, origin: typed.origin }));
      return;
    }
    const input = event.currentTarget.elements.namedItem(found);
    if (input instanceof HTMLElement) input.focus();
  };
  return (
    <form className="form" noValidate onSubmit={save}>
      <Field label={t('product.name')} name="name" maxLength={120} autoComplete="off" value={typed.name} error={problem === 'name' ? t('product.name.missing') : null} onChange={({ target }) => { change({ name: target.value }); }} />
      {language !== null && (
        <div className="said">
          <Field label={t(`add.there.${language}`)} name="there" lang={language} maxLength={120} autoComplete="off" value={typed.there} hint={t('add.there.why', { country: inSentence(typed.origin, i18n) })}
            error={problem === 'there' ? t(`add.there.${language}.missing`) : null} onChange={({ target }) => { change({ there: target.value }); }} />
          {(name !== '' || there !== '') && <div className="actions"><OutLink look="quiet" to={name === '' ? translateLink(there, typed.origin, true) : translateLink(name, typed.origin)}>{t('add.translate')}</OutLink></div>}
        </div>
      )}
      <div className="pair">
        <Select label={t('add.kind')} name="niche" value={typed.niche} error={problem === 'niche' ? t('add.kind.missing') : null} onChange={({ target }) => { change({ niche: target.value }); }}>
          <option value="">{t('add.kind.none')}</option>
          {NICHES.map((niche) => <option key={niche} value={niche}>{t(`niche.${niche}`)}</option>)}
        </Select>
        <Select label={t('add.origin')} name="origin" value={typed.origin} onChange={({ target }) => { change({ origin: target.value as Origin }); }}>
          {ORIGINS.map((origin) => <option key={origin} value={origin}>{countryName(origin, i18n)}</option>)}
        </Select>
      </div>
      {error !== null && <p className="neg" role="alert">{t(error)}</p>}
      <div className="actions"><button type="submit" className="btn primary" aria-disabled={busy}>{t(submit)}</button></div>
    </form>
  );
}
