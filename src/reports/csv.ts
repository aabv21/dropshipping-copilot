import { type Locale, REGION } from '../../supabase/functions/_shared/locale.ts';
import type { Cell, Sheet } from './cells.ts';

/**
 * Where a spreadsheet could start reading a formula, also in the wide letters that Asian keyboards write. Not only at the start: a program
 * that splits by another separator than ours ignores the quotes, and cuts the text there.
 */
const FORMULA = /(^|[,;|\t\r\n])(?=[\s"]*[=+\-@＝＋－＠])|^(?=[\t\r\n])/g;

/** Someone else's text can reach a note or a product name: an apostrophe makes a spreadsheet show it instead of running it. */
const quote = (text: string) => `"${text.replace(FORMULA, "$1'").replaceAll('"', '""')}"`;

/**
 * One sheet as text. Spreadsheets split and read it as the computer's region says: with a decimal comma, the separator is a semicolon.
 * NOTE: the region comes from the language, right for Colombia. Mexico writes a decimal point: take it from the country once there is another.
 */
export function toCsv({ columns, rows }: Sheet, locale: Locale): string {
  const number = new Intl.NumberFormat(REGION[locale], { useGrouping: false, maximumFractionDigits: 6 });
  const separator = number.format(1.5) === '1,5' ? ';' : ',';
  const write = (cell: Cell) => (cell === null ? '' : typeof cell === 'string' ? quote(cell) : cell.kind === 'day' ? cell.value : number.format(cell.value));
  const lines = [columns.map(({ title }) => title), ...rows].map((row) => `${row.map(write).join(separator)}\r\n`);
  // The mark at the start is what makes Excel read the accents well.
  return `\uFEFF${lines.join('')}`;
}
