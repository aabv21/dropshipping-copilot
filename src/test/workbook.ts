import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** What each sheet of an Excel file has, read with programs that know nothing about the one that wrote it. Formulas would show up as text with `=`. */
export function readWorkbook(file: Uint8Array): Map<string, (string | number | null)[][]> {
  const folder = mkdtempSync(join(tmpdir(), 'workbook-'));
  try {
    const path = join(folder, 'file.xlsx');
    writeFileSync(path, file);
    // Checks every size and checksum, and throws if one is wrong.
    execFileSync('unzip', ['-tq', path]);
    const part = (name: string) => {
      const found = new DOMParser().parseFromString(execFileSync('unzip', ['-p', path, name], { encoding: 'utf8', maxBuffer: 1e9 }), 'application/xml');
      if (found.querySelector('parsererror') !== null) throw new Error(`${name} is not well formed`);
      return found;
    };
    return new Map([...part('xl/workbook.xml').querySelectorAll('sheet')].map((sheet, index) => {
      const rows = [...part(`xl/worksheets/sheet${String(index + 1)}.xml`).querySelectorAll('row')];
      return [sheet.getAttribute('name') ?? '', rows.map((row) => [...row.querySelectorAll('c')].map((cell) => {
        const formula = cell.querySelector('f');
        if (formula !== null) return `=${formula.textContent}`;
        if (cell.getAttribute('t') === 'inlineStr') return cell.textContent;
        const value = cell.querySelector('v')?.textContent;
        return value === undefined ? null : Number(value);
      }))];
    }));
  } finally {
    rmSync(folder, { recursive: true });
  }
}
