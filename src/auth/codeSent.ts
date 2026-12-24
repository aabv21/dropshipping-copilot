const KEY = 'code-sent';
/** How long a code works, as set in `supabase/config.toml`. */
const HOUR_MS = 60 * 60 * 1_000;

export type CodeSent = { email: string; at: number };

/** The code this tab is waiting for: a phone may reload the app while the person is reading their email. */
export function readCodeSent(): CodeSent | null {
  const sent = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as CodeSent | null;
  return sent !== null && Date.now() - sent.at < HOUR_MS ? sent : null;
}

export function keepCodeSent(email: string): CodeSent {
  const sent = { email, at: Date.now() };
  sessionStorage.setItem(KEY, JSON.stringify(sent));
  return sent;
}

export const forgetCodeSent = () => { sessionStorage.removeItem(KEY); };
