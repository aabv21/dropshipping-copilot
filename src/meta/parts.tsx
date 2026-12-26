import type { ReactNode } from 'react';
import { Link } from 'react-router';

import { dayAt } from '../../supabase/functions/_shared/days.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { dayName } from '../i18n/dates.ts';
import type { I18n } from '../i18n/index.ts';
import { useI18n } from '../i18n/index.ts';
import { Icon } from '../ui/Icon.tsx';
import type { MetaRow, No } from './useMeta.ts';

export const HERE = '/more/meta';
export const FILE = '/ledger/import?what=ads';
export const stepTo = (step: number) => `${HERE}/connect/${String(step)}`;

const CAN = ['meta.can.spent', 'meta.can.chats', 'meta.can.names'] as const;
const CANNOT = ['meta.cannot.create', 'meta.cannot.spend', 'meta.cannot.people', 'meta.cannot.pay'] as const;

/** What Meta, or our server, didn't let do, and what to do about it. */
export const sayNo = ({ why, extra = [] }: No, { locale, t }: I18n) => t(`meta.no.${why}`, { extra: new Intl.ListFormat(REGION[locale]).format(extra) });

/** When the numbers were read, in the time of the account, as its days are. */
export function sayRead({ read_at: at, timezone }: MetaRow, { locale, t }: I18n): string | null {
  if (at === null) return null;
  const day = dayAt(at, timezone);
  const time = new Intl.DateTimeFormat(REGION[locale], { hour: 'numeric', minute: '2-digit', timeZone: timezone ?? 'America/Bogota' }).format(new Date(at));
  return day === dayAt(new Date(), timezone) ? t('meta.read.today', { time }) : t('meta.read.day', { day: dayName(day, locale), time });
}

/** What the key lets the app do, and what it doesn't. */
export function Can() {
  const { t } = useI18n();
  return (
    <section className="card c5">
      <h2>{t('meta.can')}</h2>
      <div className="sorts">
        <div><h3>{t('meta.can.yes')}</h3><ul>{CAN.map((key) => <li key={key}><Icon name="check" /><span>{t(key)}</span></li>)}</ul></div>
        <div><h3>{t('meta.can.no')}</h3><ul>{CANNOT.map((key) => <li key={key}><Icon name="cross" /><span>{t(key)}</span></li>)}</ul></div>
      </div>
      <p className="muted small">{t('meta.can.how')}</p>
    </section>
  );
}

export function Alone({ look = '', children }: { look?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <section className={`card ${look}`}>
      <div className="top"><h2>{t('meta.alone')}</h2><span className="chip"><Icon name="star" />{t('plan.premium')}</span></div>
      {children}
    </section>
  );
}

export function WithFile() {
  const { t } = useI18n();
  return <section className="card"><h2>{t('shop.file')}</h2><p>{t('meta.file.what')}</p><div className="actions"><Link className="btn" to={FILE}>{t('import.title')}</Link></div></section>;
}
