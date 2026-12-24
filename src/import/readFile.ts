import { readCsv } from './readCsv.ts';
import { type FileProblem, isExcel, readXlsx } from './readXlsx.ts';
import type { Table } from './table.ts';

/** Both are said before choosing the file. */
export const MOST_MB = 5;
export const MOST_ROWS = 2_000;

export type ReadProblem = FileProblem | 'too_long' | 'empty';

/** Everything happens on the device: the file isn't sent anywhere. */
export async function readFile(file: Blob): Promise<Table | { error: ReadProblem }> {
  if (file.size > MOST_MB * 1024 * 1024) return { error: 'too_big' };
  const bytes = new Uint8Array(await file.arrayBuffer());
  // What it is comes from what it has: many shops give the name of an Excel file to one with text, or to a web page.
  if (!isExcel(bytes) && /^\s*</.test(new TextDecoder().decode(bytes.subarray(0, 200)))) return { error: 'not_excel' };
  const table = isExcel(bytes) ? await readXlsx(bytes) : readCsv(bytes);
  if ('error' in table) return table;
  return table.rows.length === 0 ? { error: 'empty' } : table.rows.length > MOST_ROWS ? { error: 'too_long' } : table;
}
