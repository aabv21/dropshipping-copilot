import { FRESH_DAYS, latest } from '../../supabase/functions/_shared/decision/facts.ts';
import { REGION } from '../../supabase/functions/_shared/locale.ts';
import { formatMoney } from '../../supabase/functions/_shared/money.ts';
import type { I18n } from '../i18n/index.ts';
import type { StepId } from './steps.ts';
import type { Check } from './useChecks.ts';

/** Where the person sells. The app calls it "your country": its name is only for the message to a supplier. */
export const HERE = 'CO';

export const countryName = (country: string, { locale }: I18n) => new Intl.DisplayNames(REGION[locale], { type: 'region' }).of(country) ?? country;
/** The same inside a sentence, where English says "in the United States". */
export const inSentence = (country: string, i18n: I18n) => `${country === 'US' && i18n.locale === 'en' ? 'the ' : ''}${countryName(country, i18n)}`;
export const pesos = (minor: number, { locale }: I18n) => formatMoney({ minor, currency: 'COP' }, locale);
export const formatNumber = (n: number, { locale }: I18n) => new Intl.NumberFormat(REGION[locale]).format(n);

/** With its sign, also when it is more. */
export const signed = (n: number, { locale }: I18n) => new Intl.NumberFormat(REGION[locale], { signDisplay: 'exceptZero' }).format(n);

/** What was seen in a step, in a sentence. */
export function sayStep(id: StepId, { observations, origin }: Check, today: string, i18n: I18n): string {
  const { t } = i18n;
  const { trends_origin: there, trends_here: here, amazon, tiktok, offers_here: sold, ads_here: ads } = latest(observations, today);
  if (id === 'trends') return there === undefined || here === undefined ? '' : `${t(`trend.there.${there.trend}`, { country: inSentence(origin, i18n) })}, ${t(`trend.here.${here.trend}`)}`;
  if (id === 'abroad') return amazon === undefined || tiktok === undefined ? '' : `${t(`amazon.${amazon.rank}`)} ${t(tiktok.found ? 'tiktok.yes' : 'tiktok.no')}`;
  if (id === 'offers') {
    if (sold === undefined) return '';
    const prices = { low: pesos(sold.low ?? 0, i18n), high: pesos(sold.high ?? 0, i18n), n: formatNumber(sold.offers, i18n) };
    return t(sold.offers === 0 ? 'offers.none' : sold.offers === 1 ? 'offers.one' : 'offers.other', prices);
  }
  if (id === 'ads') return ads === undefined ? '' : t(ads.ads === 0 ? 'ads.none' : ads.ads === 1 ? 'ads.one' : 'ads.other', { n: formatNumber(ads.ads, i18n) });
  return t('about.done');
}

/** What is known today of a product there and here, short enough for a list. */
export function sayPlaces(check: Check, today: string, i18n: I18n): { there: string; here: string } {
  const { t } = i18n;
  const { trends_origin: there, trends_here: here, amazon, tiktok } = latest(check.observations, today);
  const say = (...parts: string[]) => parts.filter((part) => part !== '').join(' ') || t('seen.nothing', { n: FRESH_DAYS });
  return {
    there: say(there === undefined ? '' : t(`seen.${there.trend}`), amazon === undefined ? '' : t(`amazon.${amazon.rank}`), tiktok === undefined ? '' : t(tiktok.found ? 'tiktok.yes' : 'tiktok.no')),
    here: say(here === undefined ? '' : t(`seen.${here.trend}`), sayStep('offers', check, today, i18n) || sayStep('ads', check, today, i18n)),
  };
}
