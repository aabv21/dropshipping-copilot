import { type ReactNode, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router';

import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import { CHANNELS, EXPERIENCES, NICHES } from '../../supabase/functions/_shared/niches.ts';
import { AccountCard } from '../account/AccountCard.tsx';
import { DeleteAccount } from '../account/DeleteAccount.tsx';
import { BudgetForm } from '../budget/BudgetForm.tsx';
import { canReadAloud } from '../ask/useReadAloud.ts';
import { type Locale, useI18n } from '../i18n/index.ts';
import { READ_KEY } from '../lib/offlineCache.ts';
import { Group } from '../profile/choices.tsx';
import { ProfileForm } from '../profile/ProfileForm.tsx';
import { type Profile, useProfile } from '../profile/useProfile.ts';
import { PALETTE, THEME } from '../theme/theme.ts';
import { DataNotice } from '../ui/DataNotice.tsx';
import { Sheet } from '../ui/Sheet.tsx';

const LANGUAGES: readonly { locale: Locale; name: string }[] = [{ locale: 'es', name: 'Español' }, { locale: 'en', name: 'English' }];
const BRANDS: ReadonlySet<string> = new Set(['shopify', 'mercado_libre', 'whatsapp']);

/** The panels are part of the address, so the back button of a phone closes them. */
const OPEN = { profile: '?open=profile', budget: '?open=budget' };

function Lines({ rows }: { rows: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <table className="parts">
      <tbody>{rows.map(([label, value]) => <tr key={label}><th scope="row">{label}</th><td>{value}</td></tr>)}</tbody>
    </table>
  );
}

function BudgetCard({ profile }: { profile: Profile }) {
  const { locale, t } = useI18n();
  const pesos = (minor: number | null) => (minor === null ? t('profile.unset') : <span className="num">{formatMoney({ minor, currency: 'COP' }, locale)}</span>);
  return (
    <section className="card budget">
      <h2>{t('budget.title')}</h2>
      <Lines rows={[[t('budget.month'), pesos(profile.monthly_test_budget)], [t('budget.max'), pesos(profile.max_loss_per_test)]]} />
      <div className="actions"><Link className="btn" to={OPEN.budget} preventScrollReset>{t('budget.edit')}</Link></div>
    </section>
  );
}

function ProfileCard({ profile }: { profile: Profile }) {
  const { locale, t } = useI18n();
  // One sentence: only its first word and the brands keep their capital letter.
  const sentence = (names: { key: string; name: string }[]) => (names.length === 0 ? t('profile.unset') : new Intl.ListFormat(REGION[locale]).format(
    names.map(({ key, name }, index) => (index === 0 || BRANDS.has(key) ? name : name.toLocaleLowerCase(REGION[locale]))),
  ));
  const niches = (chosen: readonly string[]) => sentence(NICHES.filter((key) => chosen.includes(key)).map((key) => ({ key, name: t(`niche.${key}`) })));
  const experience = EXPERIENCES.find((key) => key === profile.experience);
  return (
    <section className="card profile">
      <h2>{t('profile.title')}</h2>
      <Lines rows={[
        [t('profile.name'), profile.display_name ?? t('profile.unset')],
        [t('profile.country'), t('country.co')],
        [t('profile.channels'), sentence(CHANNELS.filter((key) => profile.sells_on.includes(key)).map((key) => ({ key, name: t(`channel.${key}`) })))],
        [t('niches.liked'), niches(profile.niches_liked)],
        [t('niches.never'), niches(profile.niches_never)],
        [t('profile.xp'), t(experience === undefined ? 'profile.unset' : `xp.${experience}`)],
      ]} />
      <div className="actions"><Link className="btn" to={OPEN.profile} preventScrollReset>{t('profile.edit')}</Link><Link className="btn" to="/more/learned">{t('learned.title')}</Link></div>
    </section>
  );
}

function ShopCard() {
  const { t } = useI18n();
  return (
    <section className="card">
      <h2>{t('shop.title')}</h2>
      <p>{t('shop.more')}</p>
      <div className="actions"><Link className="btn" to="/more/shop">{t('shop.more.go')}</Link></div>
    </section>
  );
}

function MetaCard() {
  const { t } = useI18n();
  return (
    <section className="card">
      <h2>{t('meta.title')}</h2>
      <p>{t('meta.more')}</p>
      <div className="actions"><Link className="btn" to="/more/meta">{t('meta.more.go')}</Link></div>
    </section>
  );
}

function PreferencesCard() {
  const { locale, setLocale, t } = useI18n();
  const theme = THEME.useValue();
  const palette = PALETTE.useValue();
  const [readsAloud, setReadsAloud] = useState(() => localStorage.getItem(READ_KEY) !== null);
  const zone = new Intl.DateTimeFormat(REGION[locale], { timeZoneName: 'longGeneric' }).formatToParts().find(({ type }) => type === 'timeZoneName')?.value ?? '';
  return (
    <section className="card prefs">
      <h2>{t('prefs.title')}</h2>
      <Group title={t('prefs.language')}>
        <div className="pick">
          {LANGUAGES.map((language) => (
            <label key={language.locale} lang={language.locale}>
              <input type="radio" name="language" checked={locale === language.locale} onChange={() => { setLocale(language.locale); }} />{language.name}
            </label>
          ))}
        </div>
      </Group>
      <Group title={t('prefs.theme')}>
        <div className="pick">
          {THEME.options.map((key) => (
            <label key={key}><input type="radio" name="theme" checked={theme === key} onChange={() => { THEME.set(key); }} />{t(`prefs.${key}`)}</label>
          ))}
        </div>
      </Group>
      <Group title={t('prefs.color')}>
        <div className="pick">
          {PALETTE.options.map((key) => (
            <label key={key}><input type="radio" name="palette" checked={palette === key} onChange={() => { PALETTE.set(key); }} /><span className="dot" data-palette={key} />{t(`palette.${key}`)}</label>
          ))}
        </div>
      </Group>
      {canReadAloud() && (
        <label className="switch">
          <span>{t('prefs.aloud')}</span>
          <input
            type="checkbox" checked={readsAloud}
            onChange={({ target: { checked } }) => {
              if (checked) localStorage.setItem(READ_KEY, '1');
              else localStorage.removeItem(READ_KEY);
              setReadsAloud(checked);
            }}
          />
        </label>
      )}
      <p className="muted small">{t('prefs.timezone', { zone })}</p>
    </section>
  );
}

export function MoreScreen() {
  const { t } = useI18n();
  const query = useProfile();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const close = () => { void navigate('/more', { replace: true, preventScrollReset: true }); };
  const profile = query.data;

  return (
    <>
      <h1>{t('nav.more')}</h1>
      <DataNotice query={query} />
      <div className="settings">
        {profile !== undefined && <><BudgetCard profile={profile} /><ProfileCard profile={profile} /></>}
        <div className="shop lists"><ShopCard /><MetaCard /></div>
        <PreferencesCard />
        <AccountCard />
      </div>
      {profile !== undefined && params.get('open') === 'profile' && (
        <Sheet title={t('profile.edit')} onClose={close}><ProfileForm profile={profile} onSaved={close} /></Sheet>
      )}
      {profile !== undefined && params.get('open') === 'budget' && (
        <Sheet title={t('budget.edit')} onClose={close}>
          {profile.experience !== 'experienced' && <p>{t('budget.why')}</p>}
          <BudgetForm profile={profile} action={t('budget.save')} onSaved={close} />
        </Sheet>
      )}
      {params.get('open') === 'delete' && <Sheet title={t('account.delete')} onClose={close}><DeleteAccount onKeep={close} /></Sheet>}
    </>
  );
}
