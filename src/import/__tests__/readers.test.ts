// The readers of files. Every file is made here: a real one would have someone's customers in it.
import { describe, expect, test } from 'vitest';

import type { Sheet } from '../../reports/cells.ts';
import { toCsv } from '../../reports/csv.ts';
import { toXlsx } from '../../reports/xlsx.ts';
import { zipOf } from '../../test/zip.ts';
import { readCsv } from '../readCsv.ts';
import { readFile } from '../readFile.ts';
import { readXlsx } from '../readXlsx.ts';

const bytes = (text: string) => new TextEncoder().encode(text);
const cells = (file: Awaited<ReturnType<typeof readXlsx>>) => ('error' in file ? file : [file.headers, ...file.rows.map(({ cells: found }) => found)]);

describe('a .csv', () => {
  test.each([';', ',', '\t'])('separated by %j', (separator) => {
    expect(readCsv(bytes(`ID${separator}TOTAL\r\n48211${separator}59900\r\n`))).toEqual({ headers: ['ID', 'TOTAL'], rows: [{ at: 2, cells: ['48211', '59900'] }] });
  });

  test('text in quotes keeps its separators, its quotes and its line breaks', () => {
    expect(readCsv(bytes('ID,PRODUCTO\n1,"Rodillo, ""grande""\ny azul"\n2,Taza')).rows).toEqual([{ at: 2, cells: ['1', 'Rodillo, "grande"\ny azul'] }, { at: 3, cells: ['2', 'Taza'] }]);
  });

  test('a separator inside quotes does not decide which one the file uses', () => {
    expect(readCsv(bytes('"Fecha, hora, y día";TOTAL\n1;2')).headers).toEqual(['Fecha, hora, y día', 'TOTAL']);
  });

  test('written by an old Windows, with its accents', () => {
    // "TELÉFONO;Ágil" as Windows-1252 has it: É is C9 and Á is C1, which are not UTF-8.
    const old = Uint8Array.from('TELÉFONO;PRODUCTO\nx;Ágil', (letter) => letter.charCodeAt(0));
    expect(readCsv(old)).toEqual({ headers: ['TELÉFONO', 'PRODUCTO'], rows: [{ at: 2, cells: ['x', 'Ágil'] }] });
  });

  test('a title above the table is not the table, and each row keeps the number it has in the file', () => {
    expect(readCsv(bytes('Reporte de pedidos;;\n;;\nID;FECHA;TOTAL\n1;2026-12-03;10\n;;\n2;2026-12-04;20'))).toEqual({
      headers: ['ID', 'FECHA', 'TOTAL'], rows: [{ at: 4, cells: ['1', '2026-12-03', '10'] }, { at: 6, cells: ['2', '2026-12-04', '20'] }],
    });
  });

  test('what the app itself writes can be read back', () => {
    const sheet: Sheet = { name: 'x', columns: [{ title: 'Día', width: 10 }, { title: 'Nota', width: 10 }], rows: [[{ kind: 'day', value: '2026-12-03' }, 'uno; "dos"']] };
    expect(readCsv(bytes(toCsv(sheet, 'es')))).toEqual({ headers: ['Día', 'Nota'], rows: [{ at: 2, cells: ['2026-12-03', 'uno; "dos"'] }] });
  });
});

const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
const LINKS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
/** An Excel file as Excel writes it: texts shared, days as numbers with a format. */
const excel = (sheets: Record<string, string>, more: Record<string, string> = {}, book = '') => {
  const names = Object.keys(sheets);
  return zipOf({
    'xl/workbook.xml': `<workbook ${MAIN} xmlns:r="${LINKS}">${book}<sheets>${names.map((name, index) => `<sheet name="${name}" sheetId="${String(index + 1)}" r:id="rId${String(index + 1)}"/>`).join('')}</sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `<Relationships>${names.map((name, index) => `<Relationship Id="rId${String(index + 1)}" Target="${index === 1 ? '/xl/' : ''}worksheets/${name}.xml"/>`).join('')}</Relationships>`,
    ...Object.fromEntries(names.map((name) => [`xl/worksheets/${name}.xml`, `<worksheet ${MAIN}><sheetData>${sheets[name] ?? ''}</sheetData></worksheet>`])),
    ...more,
  });
};
const STYLES = `<styleSheet ${MAIN}><numFmts count="2"><numFmt numFmtId="170" formatCode="dd/mm/yyyy;@"/><numFmt numFmtId="171" formatCode="#,##0 &quot;días&quot;"/></numFmts>
<cellStyleXfs><xf numFmtId="14"/></cellStyleXfs><cellXfs><xf numFmtId="0"/><xf numFmtId="14"/><xf numFmtId="170"/><xf numFmtId="171"/></cellXfs></styleSheet>`;

describe('an Excel file', () => {
  test('texts shared by many cells, texts of their own, numbers, days and gaps', async () => {
    const file = await excel({
      hoja: `<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="inlineStr"><is><t>FECHA</t></is></c><c r="D1" t="s"><v>1</v></c></row>
        <row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3" s="1"><v>46359.6</v></c><c r="D3" s="3"><v>59900</v></c></row>
        <row r="4"><c r="A4"><v>48212</v></c><c r="B4" s="2"><v>46360</v></c><c r="D4" t="str"><f>A1</f><v>59.900</v></c></row>
        <row r="5"><c r="A5"><v>1.5</v></c><c r="B5" t="d"><v>2026-12-05T00:00:00</v></c><c r="D5"/></row>`,
    }, { 'xl/sharedStrings.xml': `<sst ${MAIN}><si><t>ID</t></si><si><r><t>TO</t></r><r><t>TAL</t></r><rPh><t>no</t></rPh></si><si><t xml:space="preserve">Rodillo &amp; más</t></si></sst>`, 'xl/styles.xml': STYLES });
    expect(await readXlsx(file)).toEqual({
      headers: ['ID', 'FECHA', '', 'TOTAL'],
      rows: [
        { at: 3, cells: ['Rodillo & más', '2026-12-03', '', '59900'] },
        { at: 4, cells: ['48212', '2026-12-04', '', '59.900'] },
        // A number with decimals is written so that it can't be taken for thousands.
        { at: 5, cells: ['1,5', '2026-12-05'] },
      ],
    });
  });

  test('days counted from 1904, as an old Mac does', async () => {
    const file = await excel({ hoja: '<row r="1"><c r="A1" t="str"><v>FECHA</v></c><c r="B1" t="str"><v>X</v></c></row><row r="2"><c r="A2" s="1"><v>44897</v></c></row>' }, { 'xl/styles.xml': STYLES }, '<workbookPr date1904="1"/>');
    expect(cells(await readXlsx(file))).toEqual([['FECHA', 'X'], ['2026-12-03']]);
  });

  test('the first sheet with something in it', async () => {
    const row = (value: string) => `<row r="1"><c r="A1" t="str"><v>${value}</v></c><c r="B1" t="str"><v>B</v></c></row><row r="2"><c r="A2"><v>1</v></c></row>`;
    expect(cells(await readXlsx(await excel({ portada: '<row r="1"><c r="A1" t="str"><v>Reporte</v></c></row>', datos: row('A'), otra: row('Z') })))).toEqual([['A', 'B'], ['1']]);
  });

  test('what the app itself writes can be read back', async () => {
    const sheet: Sheet = { name: 'x', columns: [{ title: 'Día', width: 10 }, { title: 'Cuánto', width: 10 }], rows: [[{ kind: 'day', value: '2026-12-03' }, { kind: 'pesos', value: 59_900 }]] };
    expect(cells(await readXlsx(toXlsx([sheet])))).toEqual([['Día', 'Cuánto'], ['2026-12-03', '59900']]);
  });

  test('one that opens to more than 50 MB is not opened, whatever size it says it has', async () => {
    const heavy = await excel({ hoja: ' '.repeat(51 * 1024 * 1024) });
    expect(heavy.length).toBeLessThan(200_000);
    expect(await readXlsx(heavy)).toEqual({ error: 'too_big' });
    // The size written in the file is not to be trusted: here it says 1 byte.
    expect(await readXlsx(await zipOf({ 'xl/workbook.xml': ' '.repeat(51 * 1024 * 1024) }, { size: 1 }))).toEqual({ error: 'too_big' });
  });

  test('a few cells far to the right don\'t fill the memory with the ones before them', async () => {
    const far = (count: number, cell: string) => Array.from({ length: count }, (_, index) => `<row r="${String(index + 2)}">${cell}</row>`).join('');
    const top = '<row r="1"><c r="A1" t="str"><v>A</v></c><c r="B1" t="str"><v>B</v></c></row>';
    expect(await readXlsx(await excel({ hoja: top + far(100, '<c r="XFD1"><v>1</v></c>') }))).toEqual({ error: 'too_big' });
    // Also when each sheet has only a few of them.
    expect(await readXlsx(await excel(Object.fromEntries(Array.from({ length: 50 }, (_, index) => [`h${String(index)}`, '<row r="1"><c r="XFD1"><v>1</v></c></row>']))))).toEqual({ error: 'too_big' });
    // Excel writes the empty ones too when they have a color: those take no room.
    expect(cells(await readXlsx(await excel({ hoja: `${top}<row r="2"><c r="A2"><v>1</v></c><c r="XFD2" s="1"/></row>` })))).toEqual([['A', 'B'], ['1']]);
  });

  test('what is not an Excel file of today says so', async () => {
    const ole = [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1];
    expect(await readXlsx(Uint8Array.from([...ole, ...new Uint8Array(600)]))).toEqual({ error: 'not_excel' });
    // With a password, Excel wraps the file in the old kind of box.
    expect(await readXlsx(Uint8Array.from([...ole, ...new Uint8Array(100), ...Array.from('EncryptedPackage', (letter) => [letter.charCodeAt(0), 0]).flat()]))).toEqual({ error: 'locked' });
    expect(await readXlsx(await zipOf({ 'word/document.xml': '<a/>' }))).toEqual({ error: 'not_excel' });
    expect(await readXlsx((await excel({ hoja: '' })).slice(0, -30))).toEqual({ error: 'not_excel' });
    expect(await readXlsx(await excel({ hoja: '</sheetData><broken' }))).toEqual({ error: 'not_excel' });
    // Definitions inside the file can grow without end when they are opened, and Excel never writes them.
    expect(await readXlsx(await zipOf({ 'xl/workbook.xml': '<!DOCTYPE a [<!ENTITY x "y">]><workbook/>' }))).toEqual({ error: 'not_excel' });
  });
});

describe('any file', () => {
  const file = (content: BlobPart, name = 'pedidos.csv') => new File([content], name);
  test('what it is comes from what it has, not from its name', async () => {
    expect(await readFile(file((await excel({ hoja: '<row r="1"><c r="A1" t="str"><v>A</v></c><c r="B1" t="str"><v>B</v></c></row><row r="2"><c r="A2"><v>1</v></c></row>' })), 'pedidos.csv'))).toMatchObject({ headers: ['A', 'B'] });
    expect(await readFile(file('A;B\n1;2', 'pedidos.xlsx'))).toMatchObject({ headers: ['A', 'B'] });
    // Many shops call "Excel" a web page.
    expect(await readFile(file('<html><table><tr><td>A</td></tr></table>', 'pedidos.xls'))).toEqual({ error: 'not_excel' });
  });

  test('too heavy, too long, or with nothing in it', async () => {
    expect(await readFile(file(new Uint8Array(5 * 1024 * 1024 + 1)))).toEqual({ error: 'too_big' });
    expect(await readFile(file(`A;B\n${'1;2\n'.repeat(2_001)}`))).toEqual({ error: 'too_long' });
    expect(await readFile(file(`A;B\n${'1;2\n'.repeat(2_000)}`))).toMatchObject({ headers: ['A', 'B'] });
    expect(await readFile(file('A;B\n'))).toEqual({ error: 'empty' });
    expect(await readFile(file(''))).toEqual({ error: 'empty' });
  });
});
