import type { Cell, Sheet } from './cells.ts';

// An Excel file is a zip with a few XML files. Written here because the libraries that do it bring far more than this needs
// (docs/app.md, "Reports").

const ENTITIES = new Map([['&', '&amp;'], ['<', '&lt;'], ['>', '&gt;'], ['"', '&quot;']]);
/** XML has no way to write most control characters, and one of them would make Excel call the whole file broken. */
const xml = (text: string) => text.replace(/[\p{Cc}\p{Cs}\uFFFE\uFFFF]/gu, (found) => ('\t\n\r'.includes(found) ? found : '')).replace(/[&<>"]/g, (found) => ENTITIES.get(found) ?? '');

const FORMATS = { count: '#,##0', pesos: '"$" #,##0;-"$" #,##0', dollars: '"US$" #,##0.00', decimal: '#,##0.00', percent: '0.0%' } as const;
const KINDS = Object.keys(FORMATS) as (keyof typeof FORMATS)[];
/** The style of each cell is its place in the list of `styles`: plain, title, day, and then one per kind of number. */
const [TITLE, DAY, NUMBERS] = [1, 2, 3];

const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const DOCUMENT = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const PACKAGE = 'http://schemas.openxmlformats.org/package/2006';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml';

// Format 14 is the short date, written as each computer's region does.
const styles = `${HEAD}<styleSheet ${MAIN}>
<numFmts count="${String(KINDS.length)}">${KINDS.map((kind, index) => `<numFmt numFmtId="${String(164 + index)}" formatCode="${xml(FORMATS[kind])}"/>`).join('')}</numFmts>
<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>
<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${String(NUMBERS + KINDS.length)}">${[[0, 0], [0, 1], [14, 0], ...KINDS.map((_, index) => [164 + index, 0])]
  .map(([format, font]) => `<xf numFmtId="${String(format)}" fontId="${String(font)}" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/>`).join('')}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
</styleSheet>`;

/** Days are counted from the one before 1900. */
const serial = (day: string) => (Date.parse(day) - Date.UTC(1899, 11, 30)) / 86_400_000;

function cellXml(cell: Cell, at: string, style = 0): string {
  if (cell === null) return `<c r="${at}"/>`;
  // Marked as text, so nothing in it can run.
  if (typeof cell === 'string') return `<c r="${at}" s="${String(style)}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`;
  if (cell.kind === 'day') return `<c r="${at}" s="${String(DAY)}"><v>${String(serial(cell.value))}</v></c>`;
  return `<c r="${at}" s="${String(NUMBERS + KINDS.indexOf(cell.kind))}"><v>${String(cell.value)}</v></c>`;
}

function sheetXml({ columns, rows }: Sheet): string {
  // NOTE: up to 26 columns, a letter each. No report has half of them.
  const rowXml = (row: readonly Cell[], index: number, style?: number) =>
    `<row r="${String(index)}">${row.map((cell, column) => cellXml(cell, `${String.fromCharCode(65 + column)}${String(index)}`, style)).join('')}</row>`;
  const cols = columns.map(({ width }, index) => `<col min="${String(index + 1)}" max="${String(index + 1)}" width="${String(width)}" customWidth="1"/>`).join('');
  return `${HEAD}<worksheet ${MAIN}>
<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>
${cols === '' ? '' : `<cols>${cols}</cols>`}
<sheetData>${rowXml(columns.map(({ title }) => title), 1, TITLE)}${rows.map((row, index) => rowXml(row, index + 2)).join('')}</sheetData>
</worksheet>`;
}

const CRC = Uint32Array.from({ length: 256 }, (_, byte) => {
  let value = byte;
  for (let bit = 0; bit < 8; bit += 1) value = (value & 1) === 1 ? 0xEDB88320 ^ (value >>> 1) : value >>> 1;
  return value;
});
function crcOf(bytes: Uint8Array): number {
  let value = 0xFFFFFFFF;
  for (const byte of bytes) value = (CRC[(value ^ byte) & 0xFF] ?? 0) ^ (value >>> 8);
  return (value ^ 0xFFFFFFFF) >>> 0;
}

/** Numbers of two and four bytes, smallest first, as a zip has them. */
function record(...fields: readonly (readonly [size: 2 | 4, value: number])[]): Uint8Array {
  const bytes = new Uint8Array(fields.reduce((sum, [size]) => sum + size, 0));
  const view = new DataView(bytes.buffer);
  let at = 0;
  for (const [size, value] of fields) {
    if (size === 2) view.setUint16(at, value, true);
    else view.setUint32(at, value, true);
    at += size;
  }
  return bytes;
}

/** NOTE: not compressed. A year of sales is under 2 MB; `CompressionStream` is the way if that gets heavy to send. */
function zip(files: readonly (readonly [name: string, content: string])[]): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const parts: Uint8Array[] = [];
  const index: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of files) {
    const [path, bytes] = [encoder.encode(name), encoder.encode(content)];
    // Version, names in UTF-8, not compressed, 1 January 1980 at midnight, checksum, both sizes, and the length of the name.
    const about = [[2, 20], [2, 0x800], [2, 0], [2, 0], [2, 0x21], [4, crcOf(bytes)], [4, bytes.length], [4, bytes.length], [2, path.length], [2, 0]] as const;
    const local = record([4, 0x04034B50], ...about);
    index.push(record([4, 0x02014B50], [2, 20], ...about, [2, 0], [2, 0], [2, 0], [4, 0], [4, offset]), path);
    parts.push(local, path, bytes);
    offset += local.length + path.length + bytes.length;
  }
  const indexSize = index.reduce((sum, { length }) => sum + length, 0);
  const end = record([4, 0x06054B50], [2, 0], [2, 0], [2, files.length], [2, files.length], [4, indexSize], [4, offset], [2, 0]);
  const file = new Uint8Array(offset + indexSize + end.length);
  let at = 0;
  for (const part of [...parts, ...index, end]) {
    file.set(part, at);
    at += part.length;
  }
  return file;
}

export function toXlsx(sheets: readonly Sheet[]): Uint8Array<ArrayBuffer> {
  const each = (make: (id: string, sheet: Sheet) => string) => sheets.map((sheet, index) => make(String(index + 1), sheet)).join('');
  const link = (id: string, type: string, target: string) => `<Relationship Id="${id}" Type="${DOCUMENT}/${type}" Target="${target}"/>`;
  const links = (content: string) => `${HEAD}<Relationships xmlns="${PACKAGE}/relationships">${content}</Relationships>`;
  return zip([
    ['[Content_Types].xml', `${HEAD}<Types xmlns="${PACKAGE}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/>${each((id) => `<Override PartName="/xl/worksheets/sheet${id}.xml" ContentType="${TYPE}.worksheet+xml"/>`)}</Types>`],
    ['_rels/.rels', links(link('rId1', 'officeDocument', 'xl/workbook.xml'))],
    ['xl/workbook.xml', `${HEAD}<workbook ${MAIN} xmlns:r="${DOCUMENT}"><sheets>${each((id, { name }) => `<sheet name="${xml(name)}" sheetId="${id}" r:id="sheet${id}"/>`)}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', links(`${each((id) => link(`sheet${id}`, 'worksheet', `worksheets/sheet${id}.xml`))}${link('styles', 'styles', 'styles.xml')}`)],
    ['xl/styles.xml', styles],
    ...sheets.map((sheet, index) => [`xl/worksheets/sheet${String(index + 1)}.xml`, sheetXml(sheet)] as const),
  ]);
}
