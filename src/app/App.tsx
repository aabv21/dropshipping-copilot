import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { type ReactNode, useState } from 'react';
import { type DataRouter, RouterProvider } from 'react-router';

import { AuthProvider, useSession } from '../auth/AuthProvider.tsx';
import { SignInScreen } from '../auth/SignInScreen.tsx';
import { useI18n } from '../i18n/index.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createUserCache } from '../lib/offlineCache.ts';
import { OnboardingScreen } from '../onboarding/OnboardingScreen.tsx';
import { useProfile } from '../profile/useProfile.ts';
import { useSettingsSync } from '../profile/useSettingsSync.ts';

function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  const [{ client, persistOptions }] = useState(() => createUserCache(userId));
  // The copy on the device may miss the last thing saved, however recent it looks: opening the app always reads again.
  const refresh = () => client.invalidateQueries();
  return <PersistQueryClientProvider client={client} persistOptions={persistOptions} onSuccess={refresh}>{children}</PersistQueryClientProvider>;
}

/** The first steps for someone new, the app for everyone else. */
function Inside({ router }: { router: DataRouter }) {
  const { t } = useI18n();
  const { data, isError, fetchStatus, isFetchedAfterMount } = useProfile();
  useSettingsSync(data);
  const canStillAnswer = !isError && fetchStatus !== 'paused' && !isFetchedAfterMount;
  // The first steps write over what they start from, so they wait for the latest. The app opens on the last data read.
  if (canStillAnswer && (data === undefined || data.onboarding_completed_at === null)) return <main className="main"><p role="status">{t('signin.entering')}</p></main>;
  if (data?.onboarding_completed_at === null) return <OnboardingScreen profile={data} />;
  return <RouterProvider router={router} />;
}

function Door({ router }: { router: DataRouter }) {
  const { t } = useI18n();
  const { status, userId, returnError } = useSession();
  if (status === 'loading') return <main className="main"><p role="status">{t('signin.entering')}</p></main>;
  if (userId === null) return <SignInScreen returnError={returnError} />;
  return <UserData key={userId} userId={userId}><Inside router={router} /></UserData>;
}

export function App({ router }: { router: DataRouter }) {
  return <I18nProvider><AuthProvider><Door router={router} /></AuthProvider></I18nProvider>;
}
