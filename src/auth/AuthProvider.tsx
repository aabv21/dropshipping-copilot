import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { clearCache, isOffline } from '../lib/offlineCache.ts';
import { clearStoredSession, readStoredSession, type StoredSession } from '../lib/storedSession.ts';
import { supabase } from '../lib/supabase.ts';
import { stopEverywhere, stopPush } from '../notices/push.ts';
import { type AuthErrorKey, toAuthErrorKey } from './emailAuth.ts';

export interface Session {
  status: 'loading' | 'signed_out' | 'signed_in';
  userId: string | null;
  email: string | null;
  /** Why a sign-in with Google didn't work, once back in the app. */
  returnError: AuthErrorKey | null;
  /** Null when it worked. Leaving this device always works; leaving every device needs the server. */
  signOut: (everywhere?: boolean) => Promise<AuthErrorKey | null>;
  /** After the account was deleted: takes everything of it off this device. */
  forget: () => Promise<void>;
  /** The account was deleted a moment ago, and the entrance has to say so. */
  deleted: boolean;
}

const SessionContext = createContext<Session | null>(null);

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (session === null) throw new Error('useSession needs an AuthProvider above it');
  return session;
}

/** What Google's round trip left in the address: a code to exchange, or an error, in either half of it. */
function readReturn(): { waiting: boolean; error: AuthErrorKey | null } {
  const params = [new URLSearchParams(location.search), new URLSearchParams(location.hash.slice(1))];
  const reason = params.map((half) => half.get('error_description') ?? half.get('error') ?? '').join('');
  if (reason !== '') return { waiting: false, error: reason.includes('not_invited') ? 'auth.error.not_invited' : 'auth.error.generic' };
  return { waiting: params.some((half) => half.has('code')), error: null };
}

/** How long the server has to close the session before this device leaves anyway. */
const GOODBYE_MS = 2_000;

/** Takes everything of the person off this device, whatever the server answers. */
async function leaveDevice(): Promise<void> {
  // Asked before clearing, because it needs the session. With no connection and an hour gone, supabase-js would first try
  // to renew it for 25 seconds. It is also how the other tabs find out.
  // Before that, the notices of this device: whoever uses it next must not get them.
  const told = stopPush().catch(() => undefined).then(() => supabase.auth.signOut({ scope: 'local' }));
  const longEnough = new Promise((resolve) => { setTimeout(resolve, isOffline() ? 0 : GOODBYE_MS); });
  // Settled, not all: one that fails must not leave the session behind.
  await Promise.allSettled([clearCache(), Promise.race([told, longEnough])]);
  clearStoredSession();
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<StoredSession | null>(readStoredSession);
  const [back, setBack] = useState(readReturn);
  const [deleted, setDeleted] = useState(false);

  useEffect(() => {
    if (!back.waiting && back.error !== null) history.replaceState(null, '', location.pathname);
  }, [back]);

  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      if (session !== null) {
        const { id, email = null } = session.user;
        // Repeated on every refresh and every return to the tab: the same person must not redraw the app.
        setPerson((now) => (now?.userId === id && now.email === email ? now : { userId: id, email }));
        setBack({ waiting: false, error: null });
        setDeleted(false);
      } else if (event === 'SIGNED_OUT') {
        setPerson(null);
        void clearCache();
        // Closed from another device: this one may still get the notices.
        void stopPush();
      } else {
        // No session, but not signed out either: offline with an expired token, it keeps retrying. The saved one stands.
        setBack((now) => (now.waiting ? { waiting: false, error: 'auth.error.generic' } : now));
      }
    });
    return () => { data.subscription.unsubscribe(); };
  }, []);

  const value = useMemo<Session>(() => ({
    status: person !== null ? 'signed_in' : back.waiting ? 'loading' : 'signed_out',
    userId: person?.userId ?? null,
    email: person?.email ?? null,
    returnError: back.error,
    signOut: async (everywhere = false) => {
      if (everywhere) {
        if (isOffline() || !await stopEverywhere()) return 'auth.error.network';
        const { error } = await supabase.auth.signOut({ scope: 'global' });
        if (error !== null) return toAuthErrorKey(error);
      }
      setPerson(null);
      await leaveDevice();
      return null;
    },
    forget: async () => {
      setDeleted(true);
      setPerson(null);
      await leaveDevice();
    },
    deleted,
  }), [person, back, deleted]);

  return <SessionContext value={value}>{children}</SessionContext>;
}
