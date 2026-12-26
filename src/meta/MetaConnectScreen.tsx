import { type ReactNode, useId, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router';

import type { Account } from '../../supabase/functions/_shared/meta/graph.ts';
import { usePremium } from '../account/usePremium.ts';
import { useI18n } from '../i18n/index.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Field } from '../ui/Field.tsx';
import { OutLink } from '../ui/OutLink.tsx';
import { StepHead } from '../ui/StepHead.tsx';
import { useTask } from '../ui/useTask.ts';
import { Can, HERE, sayNo, stepTo } from './parts.tsx';
import { type MetaRow, useAccounts, useMeta, useWriteMeta } from './useMeta.ts';

const STEPS = 3;
/** Each part of making the key, and the page of Meta where it is done. */
const MAKE = [
  { key: 'app', to: 'https://developers.facebook.com/apps/creation/' },
  { key: 'user', to: 'https://business.facebook.com/settings/system-users' },
  { key: 'give' }, { key: 'token' }, { key: 'only' },
] as const satisfies readonly { key: string; to?: string }[];

const Later = () => { const { t } = useI18n(); return <Link className="btn quiet" to={HERE}>{t('shop.later')}</Link>; };
/** Meta may take a few seconds. */
const Asking = ({ busy }: { busy: boolean }) => { const { t } = useI18n(); return <p className="muted small" role="status">{busy ? t('meta.asking') : ''}</p>; };

function Head({ step, title }: { step: number; title: string }) {
  const { t } = useI18n();
  return <StepHead place={t('nav.more')} back={t('meta.title')} to={HERE} title={title} step={step} of={STEPS} />;
}

function Make() {
  const { t } = useI18n();
  return (
    <>
      <section className="card bleed c7">
        <p>{t('meta.make.what')}</p>
        <ol className="steps">
          {MAKE.map((part) => (
            <li key={part.key}>
              <h2>{t(`meta.make.${part.key}`)}</h2>
              <p>{t(`meta.make.${part.key}.how`)}</p>
              {'to' in part && <div className="actions"><OutLink to={part.to}>{t(`meta.make.${part.key}.open`)}</OutLink></div>}
            </li>
          ))}
        </ol>
        <div className="actions"><Link className="btn primary" to={stepTo(2)}>{t('meta.make.done')}</Link><Later /></div>
      </section>
      <section className="card c5"><h2>{t('meta.make.why')}</h2><p>{t('meta.make.why.what')}</p><p className="muted small">{t('meta.make.names')}</p></section>
    </>
  );
}

/** The key, on its way to our server. It isn't shown again, and the browser is asked not to remember it. */
function Key() {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const { ask } = useWriteMeta();
  const { busy, error, run } = useTask<string>();
  const [key, setKey] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const save = () => run(async () => {
    const reply = await ask({ do: 'key', key: key.trim() });
    if (reply.kind !== 'no') { void navigate(stepTo(3)); return null; }
    form.current?.querySelector('input')?.focus();
    return sayNo(reply, i18n);
  });
  return (
    <>
      <section className="card bleed c7">
        <p>{t('meta.key.where')}</p>
        <form ref={form} className="form" onSubmit={(event) => { event.preventDefault(); if (key.trim() !== '') void save(); }}>
          {/* Not a field for a password: the browser would offer to save it, and seeing it is how one knows that it is whole. */}
          <Field label={t('shop.key')} type="text" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} required value={key} error={error} hint={t('shop.key.hint')} onChange={({ target }) => { setKey(target.value); }} />
          <div className="actions"><button className="btn primary" aria-disabled={busy}>{t('meta.key.save')}</button><Link className="btn quiet" to={stepTo(1)}>{t('meta.key.how')}</Link><Asking busy={busy} /></div>
        </form>
      </section>
      <Can />
    </>
  );
}

const canRead = ({ currency }: Account) => currency === 'COP' || currency === 'USD';

/** Whose money enters the accounts, so it is said even when there is only one. */
function Choose({ accounts, now }: { accounts: readonly Account[]; now: string | null }) {
  const i18n = useI18n();
  const { t } = i18n;
  const navigate = useNavigate();
  const { ask } = useWriteMeta();
  const { busy, error, run } = useTask<string>();
  const name = useId();
  const can = accounts.filter(canRead);
  const [chosen, setChosen] = useState(can.find(({ id }) => id === now)?.id ?? (can.length === 1 ? can[0]?.id : undefined));
  const use = () => run(async () => {
    if (chosen === undefined) return t('meta.account.missing');
    const reply = await ask({ do: 'account', id: chosen });
    if (reply.kind === 'no') return sayNo(reply, i18n);
    void navigate(HERE);
    return null;
  });
  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); void use(); }}>
      <fieldset>
        <legend>{t('meta.account.which')}</legend>
        <div className="choices">
          {accounts.map((account) => (
            <label key={account.id} className="choice">
              <input type="radio" name={name} disabled={!canRead(account)} checked={chosen === account.id} onChange={() => { setChosen(account.id); }} />
              <span>
                <strong>{account.name}</strong>
                <span className="muted small">{t('meta.account.said', { id: account.id, currency: account.currency })}</span>
                {!canRead(account) && <span className="small">{t('meta.account.other')}</span>}
                {!account.isWell && <span className="small">{t('meta.account.stopped')}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {error !== null && <p className="neg" role="alert">{error}</p>}
      <div className="actions"><button className="btn primary" aria-disabled={busy}>{t('meta.account.use')}</button><Later /><Asking busy={busy} /></div>
    </form>
  );
}

function AccountStep({ meta }: { meta: MetaRow }) {
  const i18n = useI18n();
  const { t } = i18n;
  const query = useAccounts(meta.has_key);
  const { data: reply, isFetching } = query;
  const inside = (): ReactNode => {
    if (reply === undefined || (reply.kind === 'no' && isFetching)) return <Asking busy />;
    if (reply.kind === 'accounts') return <Choose accounts={reply.accounts} now={meta.account} />;
    return (
      <>
        <p role="alert">{reply.kind === 'no' ? sayNo(reply, i18n) : t('meta.no.failed')}</p>
        <div className="actions"><button type="button" className="btn primary" onClick={() => { void query.refetch(); }}>{t('meta.again')}</button><Link className="btn" to={stepTo(2)}>{t('meta.key.other')}</Link></div>
      </>
    );
  };
  return (
    <>
      <section className="card bleed c7"><p>{t('meta.account.what')}</p>{inside()}</section>
      <section className="card c5"><h2>{t('meta.account.first')}</h2><p>{t('meta.account.first.what')}</p><p>{t('meta.account.first.yours')}</p></section>
    </>
  );
}

/** Three steps, the first one in Meta. */
export function MetaConnectScreen() {
  const { t } = useI18n();
  const { step } = useParams();
  const premium = usePremium();
  const query = useMeta();
  const { data: meta } = query;
  if (premium.data === false) return <Navigate to={HERE} replace />;
  if (premium.data === undefined || meta === undefined) return <DataNotice query={premium.data === undefined ? premium : query} />;
  if (step === '1') return <><Head step={1} title={t('meta.make')} /><Make /></>;
  // There is no account to choose before the key.
  if (step === '3' && meta === null) return <Navigate to={stepTo(2)} replace />;
  if (step === '3' && meta !== null) return <><Head step={3} title={t('meta.account')} /><AccountStep meta={meta} /></>;
  return <><Head step={2} title={t('meta.key')} /><Key /></>;
}
