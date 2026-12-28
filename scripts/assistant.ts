// `pnpm assistant on --cap <usd> | off | status`. The assistant costs money, so it is off until the owner says how much it may cost in a month.

import { runAdmin, runFromTerminal, UsageError } from './admin.ts';
import type { AdminClient, AdminDeps, AdminEnv } from './admin.ts';

/** `cap` is in millionths of a dollar, as the database keeps it. */
export type AssistantCommand = { action: 'on'; cap: number } | { action: 'off' } | { action: 'status' };

const USAGE = 'Usage: pnpm assistant on --cap <usd a month> | pnpm assistant off | pnpm assistant status';
const MOST_USD = 1_000;
const MICROS = 1_000_000;

export function parseAssistantArgs(argv: readonly string[]): AssistantCommand {
  const [action, flag, cap = '', ...rest] = argv;
  if (action === 'on' && flag === '--cap' && rest.length === 0) {
    const usd = /^\d{1,4}$|^\d{1,4}\.\d{1,2}$/.test(cap) ? Number(cap) : 0;
    if (usd > 0 && usd <= MOST_USD) return { action, cap: Math.round(usd * MICROS) };
    throw new UsageError(`--cap must be an amount in dollars, with a point for the cents, up to ${String(MOST_USD)}.\n${USAGE}`);
  }
  if ((action === 'off' || action === 'status') && flag === undefined) return { action };
  throw new UsageError(USAGE);
}

export async function runAssistant(command: AssistantCommand, client: AdminClient): Promise<string> {
  const change = command.action === 'status' ? {} : command.action === 'off' ? { p_enabled: false } : { p_enabled: true, p_cap_micros: command.cap };
  const { data } = await client.rpc('manage_assistant', change).single().throwOnError();
  const usd = (micros: number) => (micros / MICROS).toFixed(2);
  return `${data.enabled ? 'On' : 'Off'}. This month: ${String(data.messages)} messages, ${String(data.drafts)} sets of ads and ${String(data.photos)} photos, about ${usd(data.spent_micros)} of ${usd(data.monthly_cap_micros)} USD.`;
}

export const main = (argv: readonly string[], env: AdminEnv, deps: AdminDeps): Promise<number> => runAdmin(() => parseAssistantArgs(argv), runAssistant, env, deps);

if (import.meta.main) await runFromTerminal(main);
