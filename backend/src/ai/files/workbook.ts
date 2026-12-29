import ExcelJS from 'exceljs';
import FormulaParser from 'fast-formula-parser';

export type CellValue = string | number | boolean | null;
export interface SheetContent {
  name: string;
  rows: CellValue[][];
}
export interface CellEdit {
  sheet: string;
  cell: string;
  value: CellValue;
}

const MAX_ROWS = 2000;
const MAX_COLUMNS = 60;

export async function openWorkbook(content: Buffer): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(content as unknown as ArrayBuffer);
  return workbook;
}

export async function saveWorkbook(workbook: ExcelJS.Workbook): Promise<Buffer> {
  calculate(workbook);
  workbook.calcProperties.fullCalcOnLoad = true;
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** Une ligne par cellule remplie : « B4 | 1500 » ou « C9 | =SUM(C2:C8) ». */
export function describeWorkbook(workbook: ExcelJS.Workbook): string {
  return workbook.worksheets
    .map((sheet) => {
      const lines = [`# Feuille « ${sheet.name} »`];
      sheet.eachRow((row, number) => {
        if (number > MAX_ROWS) return;
        row.eachCell((cell, column) => {
          if (column > MAX_COLUMNS || (cell.isMerged && cell.master !== cell)) return;
          const value = cell.formula ? `=${cell.formula}` : plainValue(cell.value, cell.text);
          if (value !== '') lines.push(`${cell.address} | ${value}`);
        });
      });
      return lines.join('\n');
    })
    .join('\n');
}

/** Change des cellules en gardant leur mise en forme. */
export function editWorkbook(workbook: ExcelJS.Workbook, edits: CellEdit[]): CellEdit[] {
  return edits.filter(({ sheet: name, cell: address, value }) => {
    if (!/^[A-Z]{1,3}[1-9]\d{0,5}$/.test(address)) return true;
    const sheet = workbook.getWorksheet(name) ?? workbook.addWorksheet(sheetName(name, workbook));
    const cell = sheet.getCell(address);
    // Une cellule ajoutée sous un tableau reprend l'apparence de celle du dessus.
    if (cell.value === null && Number(cell.row) > 1) {
      const above = sheet.getCell(Number(cell.row) - 1, Number(cell.col));
      if (Object.keys(cell.style ?? {}).length === 0) cell.style = { ...above.style };
    }
    cell.value = toCell(value);
    return false;
  });
}

export function createWorkbook(sheets: SheetContent[], accent: string): ExcelJS.Workbook {
  const workbook = new ExcelJS.Workbook();
  for (const { name, rows } of sheets) {
    const sheet = workbook.addWorksheet(sheetName(name, workbook));
    rows.forEach((row) => sheet.addRow(row.map(toCell)));
    const header = rows.findIndex((row) => row.filter((value) => value !== null && value !== '').length > 1);
    if (header >= 0) {
      sheet.getRow(header + 1).eachCell((cell) => {
        cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: `FF${accent}` } };
      });
      sheet.views = [{ state: 'frozen', ySplit: header + 1 }];
    }
    sheet.columns.forEach((column, index) => {
      const lengths = rows.slice(0, 200).map((row) => {
        const value = row[index];
        return typeof value === 'string' && !value.startsWith('=') ? value.length : 10;
      });
      column.width = Math.min(48, Math.max(10, ...lengths) + 2);
      column.eachCell?.({ includeEmpty: false }, (cell) => {
        if (typeof cell.value === 'number' || cell.formula) {
          cell.numFmt = typeof cell.value === 'number' && !Number.isInteger(cell.value) ? '#,##0.00' : '#,##0.##';
        }
        cell.alignment = { vertical: 'top', wrapText: typeof cell.value === 'string' };
      });
    });
    // Un nombre entier affiché « 12, » serait laid : format sans décimale.
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        if (typeof cell.value === 'number' && Number.isInteger(cell.value)) {
          cell.numFmt = cell.value >= 1900 && cell.value <= 2100 ? '0' : '#,##0';
        }
      }),
    );
  }
  calculate(workbook);
  workbook.eachSheet((sheet) =>
    sheet.eachRow((row) =>
      row.eachCell((cell) => {
        if (cell.formula) cell.numFmt = Number.isInteger(cell.result) ? '#,##0' : '#,##0.00';
      }),
    ),
  );
  return workbook;
}

/** CSV lisible par Excel en français : point-virgule, virgule décimale et BOM. */
export function toCsv(sheet: SheetContent): Buffer {
  const workbook = createWorkbook([sheet], '000000');
  const lines: string[] = [];
  workbook.worksheets[0]?.eachRow({ includeEmpty: true }, (row) => {
    const values = Array.from({ length: workbook.worksheets[0].columnCount }, (_, index) => {
      const cell = row.getCell(index + 1);
      const value = cell.formula ? cell.result : cell.value;
      const text = typeof value === 'number' ? String(value).replace('.', ',') : String(value ?? '');
      return /[";\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
    });
    lines.push(values.join(';'));
  });
  return Buffer.from(`\uFEFF${lines.join('\r\n')}\r\n`);
}

function sheetName(name: string, workbook: ExcelJS.Workbook): string {
  const base = name.replace(/[*?:\\/[\]]/g, ' ').replace(/^'+|'+$/g, '').trim().slice(0, 28) || 'Feuille';
  let unique = base;
  for (let n = 2; workbook.getWorksheet(unique); n++) unique = `${base} ${n}`;
  return unique;
}

function toCell(value: CellValue): ExcelJS.CellValue {
  if (typeof value === 'string' && /^=./.test(value)) return { formula: value.slice(1) } as ExcelJS.CellFormulaValue;
  return value;
}

function plainValue(value: ExcelJS.CellValue, text: string): string {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  return (value !== null && typeof value === 'object' ? text : String(value ?? '')).replace(/\s*\n\s*/g, ' ');
}

/** Calcule les formules : l'aperçu et le CSV affichent des valeurs, pas « =SUM(…) ». */
function calculate(workbook: ExcelJS.Workbook) {
  const done = new Map<string, unknown>();
  const running = new Set<string>();
  const read = (sheetName: string, row: number, col: number): unknown => {
    const sheet = workbook.getWorksheet(sheetName);
    if (!sheet || row > sheet.rowCount || col > sheet.columnCount) return null;
    const cell = sheet.getCell(row, col);
    if (!cell.formula) {
      const value = cell.value;
      if (value instanceof Date) return value.getTime() / 86_400_000 + 25_569;
      return value !== null && typeof value === 'object' ? cell.text : value;
    }
    const key = `${sheetName}!${cell.address}`;
    if (done.has(key)) return done.get(key);
    if (running.has(key)) return 0; // référence circulaire
    running.add(key);
    let result: unknown;
    try {
      result = parser.parse(cell.formula, { sheet: sheetName, row, col });
    } catch {
      result = undefined; // fonction inconnue : Excel la calculera à l'ouverture
    }
    running.delete(key);
    done.set(key, result);
    return result;
  };
  type Ref = { sheet: string; row: number; col: number };
  type Range = { sheet: string; from: { row: number; col: number }; to: { row: number; col: number } };
  const parser = new FormulaParser({
    onCell: ({ sheet, row, col }: Ref) => read(sheet, row, col),
    onRange: ({ sheet, from, to }: Range) => {
      const target = workbook.getWorksheet(sheet);
      const lastRow = Math.min(to.row, target?.rowCount ?? 0);
      const lastCol = Math.min(to.col, target?.columnCount ?? 0);
      const values: unknown[][] = [];
      for (let row = from.row; row <= lastRow; row++) {
        const line: unknown[] = [];
        for (let col = from.col; col <= lastCol; col++) line.push(read(sheet, row, col));
        values.push(line);
      }
      return values.length > 0 ? values : [[null]];
    },
  });
  for (const sheet of workbook.worksheets) {
    sheet.eachRow((row, rowNumber) =>
      row.eachCell((cell, colNumber) => {
        if (!cell.formula) return;
        const result = read(sheet.name, rowNumber, colNumber);
        const usable = typeof result === 'number' ? Number.isFinite(result) : typeof result === 'string' || typeof result === 'boolean';
        cell.value = { formula: cell.formula, result: usable ? result : undefined } as ExcelJS.CellFormulaValue;
      }),
    );
  }
}
