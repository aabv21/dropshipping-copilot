import { type Row, type Table, tableOf } from './table.ts';

// An Excel file is a zip with a few XML files. Only what a table needs is read here, for the reason that `reports/xlsx.ts` writes its own.

export type FileProblem = 'not_excel' | 'too_big' | 'locked';

/** Opened, a file can be a thousand times bigger, and there are some made to fill the memory of whoever opens them. */
const MOST_OPENED = 50 * 1024 * 1024;

class Refused extends Error {
  readonly problem: FileProblem;
  constructor(problem: FileProblem) {
    super(problem);
    this.problem = problem;
  }
}

const EXCEL_OF_TODAY = [0x50, 0x4B, 0x03, 0x04];
const EXCEL_OF_BEFORE = [0xD0, 0xCF, 0x11, 0xE0];
const startsWith = (bytes: Uint8Array, start: readonly number[]) => start.every((byte, at) => bytes[at] === byte);
export const isExcel = (bytes: Uint8Array) => startsWith(bytes, EXCEL_OF_TODAY) || startsWith(bytes, EXCEL_OF_BEFORE);

/** The files of a zip that are asked for, opened one by one and never past the limit. The sizes that the zip says aren't believed. */
function unzip(bytes: Uint8Array<ArrayBuffer>): (name: string) => Promise<string | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054B50) end -= 1;
  if (end < 0) throw new Refused('not_excel');
  const index = new Map<string, { method: number; size: number; offset: number }>();
  let at = view.getUint32(end + 16, true);
  for (let left = view.getUint16(end + 10, true); left > 0; left -= 1) {
    if (view.getUint32(at, true) !== 0x02014B50) throw new Refused('not_excel');
    const [name, extra, comment] = [view.getUint16(at + 28, true), view.getUint16(at + 30, true), view.getUint16(at + 32, true)];
    index.set(new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + name)), { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), offset: view.getUint32(at + 42, true) });
    at += 46 + name + extra + comment;
  }
  let opened = 0;
  return async (name) => {
    const file = index.get(name);
    if (file === undefined) return null;
    const start = file.offset + 30 + view.getUint16(file.offset + 26, true) + view.getUint16(file.offset + 28, true);
    const packed = new ReadableStream<Uint8Array<ArrayBuffer>>({ start: (stream) => { stream.enqueue(bytes.subarray(start, start + file.size)); stream.close(); } });
    const reader = (file.method === 0 ? packed : packed.pipeThrough(new DecompressionStream('deflate-raw'))).getReader();
    const decoder = new TextDecoder();
    let text = '';
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return text + decoder.decode();
      opened += value.length;
      if (opened > MOST_OPENED) {
        void reader.cancel();
        throw new Refused('too_big');
      }
      text += decoder.decode(value, { stream: true });
    }
  };
}

function xml(text: string): Document {
  const parsed = new DOMParser().parseFromString(text.includes('<!DOCTYPE') ? '' : text, 'application/xml');
  if (parsed.querySelector('parsererror') !== null) throw new Refused('not_excel');
  return parsed;
}
/** Some programs write every name with a prefix. */
const all = (from: Document | Element, name: string) => [...from.getElementsByTagNameNS('*', name)];

/** The text of a cell, without how Asian texts are read aloud, which goes beside it. */
const textIn = (from: Element) => all(from, 't').filter(({ parentElement }) => parentElement?.localName !== 'rPh').map(({ textContent }) => textContent).join('');

/** The formats that Excel has for days, and those that someone wrote with a day, a month or a year in them. */
const isDayFormat = (id: number, code: string | undefined) => (id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 50 && id <= 58) || /[dmy]/i.test((code ?? '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''));

/** Which of the styles of the cells write a number as a day. */
function dayStyles(styles: Document): ReadonlySet<string> {
  const codes = new Map(all(styles, 'numFmt').map((format) => [format.getAttribute('numFmtId'), format.getAttribute('formatCode') ?? '']));
  const cells = all(styles, 'cellXfs')[0];
  const formats = cells === undefined ? [] : all(cells, 'xf').map((style) => style.getAttribute('numFmtId') ?? '0');
  return new Set(formats.flatMap((id, index) => (isDayFormat(Number(id), codes.get(id)) ? String(index) : [])));
}

/** "AB12" is in the column 27, counting from 0. */
const columnOf = (place: string) => Array.from(place.replace(/\d+$/, ''), (letter) => letter.charCodeAt(0) - 64).reduce((sum, letter) => sum * 26 + letter, 0) - 1;
/** The last column that Excel has. */
const MOST_COLUMNS = 16_384;
/** In the whole file, with the gaps before each one: a single cell in the last column takes as much room as a full row. A report has far less. */
const MOST_CELLS = 500_000;

interface Book { texts: readonly string[]; days: ReadonlySet<string>; firstDay: number; /** How many cells still fit. */ room: number }

function valueOf(cell: Element, { texts, days, firstDay }: Book): string {
  const kind = cell.getAttribute('t') ?? 'n';
  if (kind === 'inlineStr') return textIn(cell);
  const value = all(cell, 'v')[0]?.textContent ?? '';
  if (kind === 's') return texts[Number(value)] ?? '';
  if (kind === 'd') return value.slice(0, 10);
  if (kind !== 'n' || value === '') return value;
  const number = Number(value);
  if (days.has(cell.getAttribute('s') ?? '')) {
    const day = new Date(firstDay + Math.floor(number) * 86_400_000);
    return Number.isNaN(day.getTime()) ? value : day.toISOString().slice(0, 10);
  }
  // With a comma: "59.123" would be taken for fifty-nine thousand, and Excel means fifty-nine and a bit.
  return String(number).replace('.', ',');
}

const rowsOf = (sheet: Document, book: Book): Row[] => all(sheet, 'row').map((row, index) => {
  const cells: string[] = [];
  let next = 0;
  for (const cell of all(row, 'c')) {
    const place = cell.getAttribute('r');
    const column = place === null ? next : columnOf(place);
    next = column + 1;
    if (column < 0 || column >= MOST_COLUMNS) throw new Refused('not_excel');
    const value = valueOf(cell, book);
    if (value === '') continue;
    // Looked at before making the room, not after.
    if (column >= cells.length) book.room -= column + 1 - cells.length;
    if (book.room < 0) throw new Refused('too_big');
    while (cells.length < column) cells.push('');
    cells[column] = value;
  }
  return { at: Number(row.getAttribute('r') ?? index + 1), cells };
});

/** The first sheet that has a table. */
export async function readXlsx(bytes: Uint8Array<ArrayBuffer>): Promise<Table | { error: FileProblem }> {
  // The old Excel, and a file of today with a password, which goes inside a box of the old kind.
  if (startsWith(bytes, EXCEL_OF_BEFORE)) return { error: new TextDecoder('utf-16le').decode(bytes).includes('EncryptedPackage') ? 'locked' : 'not_excel' };
  try {
    const open = unzip(bytes);
    const [workbook, links, texts, styles] = [await open('xl/workbook.xml'), await open('xl/_rels/workbook.xml.rels'), await open('xl/sharedStrings.xml'), await open('xl/styles.xml')];
    if (workbook === null || links === null) throw new Refused('not_excel');
    const about = xml(workbook);
    const book: Book = {
      texts: texts === null ? [] : all(xml(texts), 'si').map(textIn),
      days: styles === null ? new Set() : dayStyles(xml(styles)),
      room: MOST_CELLS,
      // Days are counted from the one before 1900, or from 1904 on an old Mac.
      firstDay: ['1', 'true'].includes(all(about, 'workbookPr')[0]?.getAttribute('date1904') ?? '') ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30),
    };
    const places = new Map(all(xml(links), 'Relationship').map((link) => [link.getAttribute('Id'), new URL(link.getAttribute('Target') ?? '', 'file:///xl/').pathname.slice(1)]));
    for (const sheet of all(about, 'sheet')) {
      const id = [...sheet.attributes].find(({ localName, prefix }) => localName === 'id' && prefix !== null)?.value;
      const content = await open(places.get(id ?? null) ?? '');
      const table = content === null ? null : tableOf(rowsOf(xml(content), book));
      if (table !== null && table.rows.length > 0) return table;
    }
    return { headers: [], rows: [] };
  } catch (error) {
    return { error: error instanceof Refused ? error.problem : 'not_excel' };
  }
}
