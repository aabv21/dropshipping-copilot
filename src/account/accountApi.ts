import type { AuthErrorKey } from '../auth/emailAuth.ts';
import { dayOf } from '../i18n/dates.ts';
import { isOffline } from '../lib/offlineCache.ts';
import { saveFile } from '../lib/saveFile.ts';
import { supabase } from '../lib/supabase.ts';

/** Status 0 is a request that never got an answer. */
const failure = (status: number): AuthErrorKey => (status === 0 ? 'auth.error.network' : 'auth.error.generic');

/** Everything the server keeps about the person, as a file on their device. Null when it is there. */
export async function downloadMyData(): Promise<AuthErrorKey | null> {
  if (isOffline()) return 'auth.error.network';
  const { data, error, status } = await supabase.rpc('export_my_data');
  if (error !== null) return failure(status);
  saveFile(`dropshipping-copilot-${dayOf(new Date())}.json`, new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  return null;
}

/** Null when nothing of the person is left on the server. */
export async function deleteMyAccount(): Promise<AuthErrorKey | 'reauth_required' | null> {
  if (isOffline()) return 'auth.error.network';
  const { error, status } = await supabase.rpc('delete_my_account');
  if (error === null) return null;
  return error.message === 'reauth_required' ? 'reauth_required' : failure(status);
}
