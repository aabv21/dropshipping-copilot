import { useEffect } from 'react';

import { isLocale, useI18n } from '../i18n/index.ts';
import { PALETTE, THEME } from '../theme/theme.ts';
import { type Profile, useSaveProfile } from './useProfile.ts';

/**
 * Language, appearance and color belong to the device and work with no connection. A device where nobody has chosen takes the
 * account's; after that the account keeps a copy of the last device used, for its emails and dates.
 * What nobody chose here is never sent: this device may not know yet what was chosen on another one.
 */
export function useSettingsSync(profile: Profile | undefined): void {
  const { locale, setLocale } = useI18n();
  const theme = THEME.useValue();
  const palette = PALETTE.useValue();
  const save = useSaveProfile();

  useEffect(() => {
    if (profile === undefined) return;
    if (localStorage.getItem('locale') === null && profile.language !== locale && isLocale(profile.language)) {
      setLocale(profile.language);
      return;
    }
    if (localStorage.getItem('theme') === null && profile.theme !== theme && THEME.is(profile.theme)) {
      THEME.set(profile.theme);
      return;
    }
    if (localStorage.getItem('palette') === null && profile.palette !== palette && PALETTE.is(profile.palette)) {
      PALETTE.set(profile.palette);
      return;
    }
    const isChosen = (setting: string) => localStorage.getItem(setting) !== null;
    const { timeZone: timezone } = Intl.DateTimeFormat().resolvedOptions();
    const news = {
      ...(profile.language !== locale && isChosen('locale') && { language: locale }),
      ...(profile.theme !== theme && isChosen('theme') && { theme }),
      ...(profile.palette !== palette && isChosen('palette') && { palette }),
      ...(profile.timezone !== timezone && { timezone }),
    };
    // If it can't be saved now, it is tried again when something of the profile changes, or the app opens.
    if (Object.keys(news).length > 0) void save(news);
  }, [profile, locale, setLocale, theme, palette, save]);
}
