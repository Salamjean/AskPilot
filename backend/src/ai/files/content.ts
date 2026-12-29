import type { CellValue, SheetContent } from './workbook.js';

/** Contenu rédigé par l'IA, indépendant du format : le serveur le met en page. */
export type Block =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'paragraph'; text: string; align?: 'left' | 'center' | 'right' | 'justify' }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'table'; header: string[]; rows: string[][] }
  | { type: 'image'; file: string }
  | { type: 'pageBreak' };

export interface Slide {
  title: string;
  text?: string;
  bullets: string[];
  table?: { header: string[]; rows: string[][] };
  chart?: { type: 'bar' | 'line' | 'pie'; labels: string[]; series: { name: string; values: number[] }[] };
  image?: string;
  notes?: string;
}

export interface Content {
  /** Couleur des titres et des en-têtes de tableau, sans « # ». */
  accent: string;
  document?: Block[];
  sheets?: SheetContent[];
  slides?: Slide[];
}

export interface Picture {
  data: Buffer;
  type: 'png' | 'jpg';
  width: number;
  height: number;
}

export const DEFAULT_ACCENT = '1F4E79';

type Raw = Record<string, unknown>;
const isObject = (value: unknown): value is Raw =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const text = (value: unknown): string =>
  typeof value === 'string' ? value : value === null || value === undefined || typeof value === 'object' ? '' : String(value);
const texts = (value: unknown) => list(value).map(text);

/** Les modèles gratuits s'écartent parfois du format demandé : on garde ce qui est exploitable. */
export function parseContent(raw: unknown): Content {
  const source = isObject(raw) ? raw : {};
  const document = list(source.document).flatMap(parseBlock);
  const sheets = list(source.sheets).filter(isObject).map(parseSheet).filter((sheet) => sheet.rows.length > 0);
  const slides = list(source.slides).filter(isObject).map(parseSlide).filter((slide) => slide.title || slide.bullets.length > 0);
  return {
    accent: /^#?([0-9a-f]{6})$/i.exec(text(source.accent))?.[1].toUpperCase() ?? DEFAULT_ACCENT,
    ...(document.length > 0 && { document }),
    ...(sheets.length > 0 && { sheets }),
    ...(slides.length > 0 && { slides }),
  };
}

function parseBlock(raw: unknown): Block[] {
  if (typeof raw === 'string') return raw.trim() ? [{ type: 'paragraph', text: raw }] : [];
  if (!isObject(raw)) return [];
  switch (raw.type) {
    case 'heading': {
      const level = Math.min(3, Math.max(1, Math.round(Number(raw.level) || 1))) as 1 | 2 | 3;
      return text(raw.text) ? [{ type: 'heading', level, text: text(raw.text) }] : [];
    }
    case 'list': {
      const items = texts(raw.items).filter(Boolean);
      return items.length > 0 ? [{ type: 'list', ordered: raw.ordered === true, items }] : [];
    }
    case 'table': {
      const table = parseTable(raw);
      return table ? [{ type: 'table', ...table }] : [];
    }
    case 'image':
      return [{ type: 'image', file: text(raw.file) }];
    case 'pageBreak':
      return [{ type: 'pageBreak' }];
    default: {
      const align = (['left', 'center', 'right', 'justify'] as const).find((value) => value === raw.align);
      return text(raw.text) ? [{ type: 'paragraph', text: text(raw.text), align }] : [];
    }
  }
}

/** Complète les lignes trop courtes : un tableau irrégulier casse les fichiers produits. */
function parseTable(raw: unknown): { header: string[]; rows: string[][] } | undefined {
  if (!isObject(raw)) return undefined;
  const header = texts(raw.header);
  const rows = list(raw.rows).map(texts).filter((row) => row.length > 0);
  const width = Math.max(header.length, ...rows.map((row) => row.length));
  if (width === 0) return undefined;
  const pad = (row: string[]) => Array.from({ length: width }, (_, index) => row[index] ?? '');
  return { header: header.length > 0 ? pad(header) : [], rows: rows.map(pad) };
}

export function parseCell(value: unknown): CellValue {
  if (value === null || value === undefined) return null;
  return typeof value === 'number' || typeof value === 'boolean' ? value : text(value);
}

function parseSheet(raw: Raw): SheetContent {
  return { name: text(raw.name) || 'Feuille', rows: list(raw.rows).map((row) => list(row).map(parseCell)) };
}

function parseSlide(raw: Raw): Slide {
  const chart = isObject(raw.chart) ? raw.chart : undefined;
  const series = list(chart?.series).filter(isObject).map((item) => ({
    name: text(item.name),
    values: list(item.values).map((value) => Number(value) || 0),
  }));
  const labels = texts(chart?.labels);
  const type = (['bar', 'line', 'pie'] as const).find((value) => value === chart?.type) ?? 'bar';
  return {
    title: text(raw.title),
    text: text(raw.text) || undefined,
    bullets: texts(raw.bullets).filter(Boolean),
    table: parseTable(raw.table),
    chart: labels.length > 0 && series.length > 0 ? { type, labels, series } : undefined,
    image: text(raw.image) || undefined,
    notes: text(raw.notes) || undefined,
  };
}

/** « **gras** » est la seule mise en forme acceptée dans un texte. */
export function boldParts(value: string): { text: string; bold: boolean }[] {
  return value
    .split(/\*\*(.+?)\*\*/g)
    .map((part, index) => ({ text: part, bold: index % 2 === 1 }))
    .filter((part) => part.text);
}
