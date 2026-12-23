import { useEffect } from 'react';

import { isLocale, useI18n } from '../i18n/index.ts';
import { isTheme, setTheme, useTheme } from '../theme/theme.ts';
import { type Profile, useSaveProfile } from './useProfile.ts';

/**
 * Language and appearance belong to the device and work with no connection. A device where nobody has chosen takes the
 * account's; after that the account keeps a copy of the last device used, for its emails and dates.
 */
export function useSettingsSync(profile: Profile | undefined): void {
  const { locale, setLocale } = useI18n();
  const theme = useTheme();
  const save = useSaveProfile();

  useEffect(() => {
    if (profile === undefined) return;
    if (localStorage.getItem('locale') === null && profile.language !== locale && isLocale(profile.language)) {
      setLocale(profile.language);
      return;
    }
    if (localStorage.getItem('theme') === null && profile.theme !== theme && isTheme(profile.theme)) {
      setTheme(profile.theme);
      return;
    }
    const device = { language: locale, theme, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone };
    const same = profile.language === device.language && profile.theme === device.theme && profile.timezone === device.timezone;
    // If it can't be saved now, it is tried again the next time the profile is read.
    if (!same) void save(device);
  }, [profile, locale, setLocale, theme, save]);
}
