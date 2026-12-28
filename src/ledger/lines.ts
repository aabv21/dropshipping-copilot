import { GROUP } from '../../supabase/functions/_shared/ledger.ts';
import type { EntryRow } from './useEntries.ts';

/** An entry as a person sees it: with what it said before, oldest first, what cancelled it, and whether another one took its place. */
export type Line = { entry: EntryRow; before: EntryRow[]; cancelled: EntryRow | undefined; replaced: boolean };

/** One line per entry, newest first. What cancels an entry is part of its line. */
export function linesOf(entries: readonly EntryRow[]): Line[] {
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const cancels = new Map(entries.map((entry) => [entry.reverses, entry]));
  const replaced = new Set(entries.map((entry) => entry.replaces));

  const historyOf = (entry: EntryRow): EntryRow[] => {
    // What it replaced may be in another month, and then it isn't here.
    const previous = entry.replaces === null ? undefined : byId.get(entry.replaces);
    return previous === undefined ? [] : [...historyOf(previous), previous];
  };
  return entries
    .filter((entry) => entry.reverses === null)
    .map((entry) => ({ entry, before: historyOf(entry), cancelled: cancels.get(entry.id), replaced: replaced.has(entry.id) }))
    .sort((a, b) => b.entry.day.localeCompare(a.entry.day) || b.entry.created_at.localeCompare(a.entry.created_at));
}

export const isIncome = ({ type }: EntryRow) => GROUP[type] === 'income';
