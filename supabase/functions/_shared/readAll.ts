const PAGE = 1_000;

/**
 * Every row of a query, however many: a total made from part of them would be wrong without looking wrong.
 * `T` is the row as the app knows it: the generated types have plain text where the database only accepts a few words.
 * The query has to ask for the exact count, and put new rows last so that none is repeated or skipped while this reads.
 */
export async function readAll<T>(readPage: (from: number, to: number) => PromiseLike<{ data: unknown[]; count: number | null }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, count } = await readPage(rows.length, rows.length + PAGE - 1);
    rows.push(...(data as T[]));
    if (rows.length >= (count ?? 0)) return rows;
    if (data.length === 0) throw new Error('the rows could not be read whole');
  }
}
