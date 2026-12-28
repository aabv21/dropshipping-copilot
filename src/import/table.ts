/** What a file has, as it is written. A day of Excel is written YYYY-MM-DD. */
export interface Table { headers: string[]; rows: Row[] }
/** `at` is the number the row has in the file, to find it there. */
export interface Row { at: number; cells: string[] }

/** The table inside a sheet. Above it there may be a title, which fills one cell, and blank rows. */
export function tableOf(rows: readonly Row[]): Table {
  const filled = rows.map(({ at, cells }) => ({ at, cells: cells.map((cell) => cell.trim()) })).filter(({ cells }) => cells.some((cell) => cell !== ''));
  const top = filled.findIndex(({ cells }) => cells.filter((cell) => cell !== '').length > 1);
  return top === -1 ? { headers: [], rows: [] } : { headers: filled[top]?.cells ?? [], rows: filled.slice(top + 1) };
}

/** Text without its accents, signs and capitals, to compare what two people wrote. */
export const simple = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}#]+/gu, ' ').trim();
