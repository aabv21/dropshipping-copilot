/**
 * The id a row of a file gets, always the same for the same row: bringing the file again doesn't bring it twice. `nth` tells apart the ones
 * that are alike in everything.
 */
export async function rowId(parts: readonly string[], nth: number): Promise<string> {
  // Written as a list, so "1" and "23" aren't the same as "12" and "3".
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([...parts, nth])))).slice(0, 16);
  // Version 8 is for ids made in a way of one's own.
  digest[6] = ((digest[6] ?? 0) & 0x0F) | 0x80;
  digest[8] = ((digest[8] ?? 0) & 0x3F) | 0x80;
  return [...digest].map((byte) => byte.toString(16).padStart(2, '0')).join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
}

/** Gives each row its id. */
export function withIds<T extends { key: readonly string[] }>(what: 'order' | 'expense', rows: readonly T[]): Promise<(T & { id: string })[]> {
  const times = new Map<string, number>();
  return Promise.all(rows.map(async (row) => {
    const key = JSON.stringify(row.key);
    const nth = times.get(key) ?? 0;
    times.set(key, nth + 1);
    return { ...row, id: await rowId([what, ...row.key], nth) };
  }));
}
