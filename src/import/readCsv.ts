import { type Row, type Table, tableOf } from './table.ts';

/** Old programs of Windows don't write UTF-8, and say nothing about it: their accents make no sense in it. */
function textOf(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

/** The one that splits the first lines the most. What is inside quotes doesn't count. */
function separatorOf(text: string): string {
  const start = text.slice(0, 10_000).replace(/"[^"]*"/g, '');
  return [';', ',', '\t'].map((mark) => ({ mark, times: start.split(mark).length })).reduce((best, one) => (one.times > best.times ? one : best)).mark;
}

export function readCsv(bytes: Uint8Array): Table {
  const text = textOf(bytes);
  const separator = separatorOf(text);
  const rows: Row[] = [];
  let cells: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { cells.push(cell); cell = ''; };
  const endRow = () => { endCell(); rows.push({ at: rows.length + 1, cells }); cells = []; };
  for (let at = 0; at < text.length; at += 1) {
    const letter = text.charAt(at);
    if (quoted) {
      if (letter !== '"') cell += letter;
      else if (text.charAt(at + 1) === '"') { cell += '"'; at += 1; } else quoted = false;
    } else if (letter === '"' && cell.trim() === '') { quoted = true; cell = ''; } else if (letter === separator) endCell();
    else if (letter === '\n') endRow();
    else if (letter !== '\r') cell += letter;
  }
  if (cell !== '' || cells.length > 0) endRow();
  return tableOf(rows);
}
