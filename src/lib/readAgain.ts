import type { QueryClient } from '@tanstack/react-query';

/** With a poor connection, being told that it was done matters more than seeing the lists change at the same time. */
const LISTS_MS = 3_000;

/** Reads some lists again, and waits a little for them: what comes next may start from what they say. */
export const readAgain = (client: QueryClient, ...lists: readonly string[][]): Promise<unknown> =>
  Promise.race([Promise.all(lists.map((queryKey) => client.invalidateQueries({ queryKey }))), new Promise((resolve) => { setTimeout(resolve, LISTS_MS); })]);
