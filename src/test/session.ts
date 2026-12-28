import { AUTH_STORAGE_KEY } from '../lib/storedSession.ts';

/** Leaves someone signed in on this device, as supabase-js saves it. By default their hour has passed, as after a day away. */
export function signInOnDevice(userId: string, expiresAt = 1): void {
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify({
    access_token: 'header.payload.signature', refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: expiresAt,
    user: { id: userId, email: `${userId}@example.com` },
  }));
}
