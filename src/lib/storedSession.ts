export const AUTH_STORAGE_KEY = 'dropshipping-copilot-auth';

export type StoredSession = { userId: string; email: string | null };

/**
 * Who is signed in, from what supabase-js saved, without asking the server. Offline with an expired token supabase-js
 * reports no session while it keeps retrying, so waiting for it would lock the person out of their own saved data.
 * It only chooses which saved data to open: the database decides what each person may read.
 */
export function parseStoredSession(raw: string | null): StoredSession | null {
  let saved: unknown;
  try {
    saved = JSON.parse(raw ?? 'null');
  } catch {
    return null;
  }
  const session = saved as { refresh_token?: unknown; user?: { id?: unknown; email?: unknown } | null } | null;
  if (typeof session?.refresh_token !== 'string' || typeof session.user?.id !== 'string') return null;
  return { userId: session.user.id, email: typeof session.user.email === 'string' ? session.user.email : null };
}

export const readStoredSession = (): StoredSession | null => parseStoredSession(localStorage.getItem(AUTH_STORAGE_KEY));

/** Everything supabase-js keeps for a session: itself and a sign-in with Google left halfway. */
export function clearStoredSession(): void {
  for (const key of [AUTH_STORAGE_KEY, `${AUTH_STORAGE_KEY}-code-verifier`]) localStorage.removeItem(key);
}
