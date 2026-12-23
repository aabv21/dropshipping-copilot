import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';

import { clearCache } from '../lib/offlineCache.ts';
import { clearStoredSession, readStoredSession, type StoredSession } from '../lib/storedSession.ts';
import { supabase } from '../lib/supabase.ts';
import { type AuthErrorKey, toAuthErrorKey } from './emailAuth.ts';

export interface Session {
  status: 'loading' | 'signed_out' | 'signed_in';
  userId: string | null;
  email: string | null;
  /** Why a sign-in with Google didn't work, once back in the app. */
  returnError: AuthErrorKey | null;
  /** Null when it worked. Leaving this device always works; leaving every device needs the server. */
  signOut: (everywhere?: boolean) => Promise<AuthErrorKey | null>;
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

export function AuthProvider({ children }: { children: ReactNode }) {
  const [person, setPerson] = useState<StoredSession | null>(readStoredSession);
  const [back, setBack] = useState(readReturn);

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
      } else if (event === 'SIGNED_OUT') {
        setPerson(null);
        void clearCache();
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
      const { error } = await supabase.auth.signOut({ scope: everywhere ? 'global' : 'local' });
      if (error !== null && everywhere) return toAuthErrorKey(error);
      // On an error supabase-js keeps the session, and the person asked to leave.
      if (error !== null) clearStoredSession();
      setPerson(null);
      await clearCache();
      return null;
    },
  }), [person, back]);

  return <SessionContext value={value}>{children}</SessionContext>;
}
