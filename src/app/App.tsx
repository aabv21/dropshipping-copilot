import { useIsRestoring } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { type ReactNode, useState } from 'react';
import { type DataRouter, RouterProvider } from 'react-router';

import { AuthProvider, useSession } from '../auth/AuthProvider.tsx';
import { SignInScreen } from '../auth/SignInScreen.tsx';
import { useI18n } from '../i18n/index.ts';
import { I18nProvider } from '../i18n/I18nProvider.tsx';
import { createUserCache } from '../lib/offlineCache.ts';
import { usePush } from '../notices/push.ts';
import { OnboardingScreen } from '../onboarding/OnboardingScreen.tsx';
import { PrivacyDoor } from '../privacy/PrivacyScreen.tsx';
import { TermsScreen } from '../privacy/TermsScreen.tsx';
import { useProfile } from '../profile/useProfile.ts';
import { useSettingsSync } from '../profile/useSettingsSync.ts';

function Entering() {
  const { t } = useI18n();
  return <main className="main"><p role="status">{t('signin.entering')}</p></main>;
}

function UserData({ userId, children }: { userId: string; children: ReactNode }) {
  const [{ client, persistOptions }] = useState(() => createUserCache(userId));
  // The copy on the device may miss the last thing saved, however recent it looks: opening the app always reads again.
  const refresh = () => client.invalidateQueries();
  return <PersistQueryClientProvider client={client} persistOptions={persistOptions} onSuccess={refresh}>{children}</PersistQueryClientProvider>;
}

/** What is inside starts counting its reads after the copy on the device is back, or that copy would pass for a fresh answer. */
function OnceRestored({ children }: { children: ReactNode }) {
  return useIsRestoring() ? <Entering /> : children;
}

/** The first steps for someone new, the app for everyone else. */
function Inside({ router }: { router: DataRouter }) {
  const [started, setStarted] = useState(false);
  const { data, isError, fetchStatus, isFetchedAfterMount } = useProfile();
  useSettingsSync(data);
  // On opening the app and not only on its own screen: it takes away the notices of whoever used this device before.
  usePush();
  const canStillAnswer = !isError && fetchStatus !== 'paused' && !isFetchedAfterMount;
  // The first steps write over what they start from, so they wait for the latest. The app opens on the last data read.
  // Once they are on screen they stay: a connection that comes back must not take away what was chosen.
  if (canStillAnswer && !started && (data === undefined || data.onboarding_completed_at === null)) return <Entering />;
  if (data?.onboarding_completed_at === null) {
    if (!started) setStarted(true);
    return <OnboardingScreen profile={data} />;
  }
  return <RouterProvider router={router} />;
}

function Door({ router }: { router: DataRouter }) {
  const { t } = useI18n();
  const { status, userId, returnError, deleted } = useSession();
  if (status === 'loading') return <Entering />;
  if (userId === null && router.state.location.pathname === '/privacy') return <PrivacyDoor />;
  if (userId === null && router.state.location.pathname === '/terms') return <TermsScreen isInside={false} />;
  if (userId === null) return <SignInScreen returnError={returnError} notice={deleted ? t('delete.done') : null} />;
  return <UserData key={userId} userId={userId}><OnceRestored><Inside router={router} /></OnceRestored></UserData>;
}

export function App({ router }: { router: DataRouter }) {
  return <I18nProvider><AuthProvider><Door router={router} /></AuthProvider></I18nProvider>;
}
