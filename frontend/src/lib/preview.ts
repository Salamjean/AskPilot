import type { Cell, Worksheet } from 'exceljs';
import { extensionOf } from './format';

/** Dessine un fichier dans `host`. Chaque bibliothèque n'est chargée que si on en a besoin. */
export async function renderPreview(file: Blob, name: string, host: HTMLElement): Promise<void> {
  switch (extensionOf(name)) {
    case 'docx':
      return renderWord(file, host);
    case 'pptx':
      return renderSlides(file, host);
    case 'xlsx':
      return renderWorkbook(file, host);
    case 'pdf':
      return renderPdf(file, host);
    case 'csv':
      return renderCsv(await file.text(), host);
    case 'md': {
      const { marked } = await import('marked');
      return renderPage(MARKDOWN_STYLE + (await marked.parse(await file.text())), host);
    }
    case 'html':
      return renderPage(await file.text(), host);
    default:
      return renderText(await file.text(), host);
  }
}

const MARKDOWN_STYLE = `<!doctype html><meta charset="utf-8"><style>
body{font:16px/1.6 system-ui,sans-serif;color:#18212f;max-width:720px;margin:0 auto;padding:32px}
table{border-collapse:collapse}td,th{border:1px solid #d5dae1;padding:6px 10px}
pre{background:#eff2f5;padding:12px;overflow:auto}img{max-width:100%}</style>`;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

/** Réduit une page de largeur fixe pour qu'elle tienne dans le cadre, sans jamais l'agrandir. */
function fitWidth(host: HTMLElement, page: HTMLElement, width: number) {
  new ResizeObserver(() => {
    if (host.clientWidth) page.style.zoom = String(Math.min(1, host.clientWidth / width));
  }).observe(host);
}

async function renderWord(file: Blob, host: HTMLElement) {
  const { renderAsync } = await import('docx-preview');
  const page = host.appendChild(element('div', 'preview-word'));
  await renderAsync(file, page, undefined, { renderAltChunks: false });
  // Les changements de section laissent parfois une page sans contenu.
  for (const sheet of page.querySelectorAll('section.docx')) {
    const body = sheet.querySelector('article');
    if (!body?.textContent?.trim() && !body?.querySelector('img, svg, canvas')) sheet.remove();
  }
  // Un lien du document ne doit ni quitter l'application ni exécuter de script.
  for (const link of page.querySelectorAll('a[href]')) {
    if (!/^(https?:|mailto:|#)/i.test(link.getAttribute('href') ?? '')) link.removeAttribute('href');
    link.setAttribute('target', '_blank');
    link.setAttribute('rel', 'noopener noreferrer');
  }
  const widths = [...page.querySelectorAll<HTMLElement>('section.docx')].map((s) => s.offsetWidth);
  fitWidth(host, page, Math.max(...widths, 1));
}

const SLIDE_WIDTH = 960;
const OFFICE_COLORS = ['#4472c4', '#ed7d31', '#a5a5a5', '#ffc000', '#5b9bd5', '#70ad47'];

async function renderSlides(file: Blob, host: HTMLElement) {
  const [{ init }, { getInstanceByDom }] = await Promise.all([
    import('pptx-preview'),
    import('echarts'),
  ]);
  const page = host.appendChild(element('div', 'preview-slides'));
  await init(page, { width: SLIDE_WIDTH }).preview(await file.arrayBuffer());
  // La bibliothèque crée les graphiques juste après avoir rendu la main.
  await new Promise((resolve) => setTimeout(resolve, 50));
  for (const node of page.querySelectorAll<HTMLElement>('[_echarts_instance_]')) {
    const chart = getInstanceByDom(node);
    const { color: colors, title } = (chart?.getOption() ?? {}) as {
      color?: string[];
      title?: { text?: string }[];
    };
    chart?.setOption({
      animation: false,
      // Sans couleur précisée dans le fichier, la bibliothèque n'en met aucune.
      ...(!colors?.length && { color: OFFICE_COLORS }),
      // Son titre par défaut est en chinois (« titre du graphique »).
      ...(title?.[0]?.text === '图表标题' && { title: { text: '' } }),
    });
  }
  fitWidth(host, page, SLIDE_WIDTH);
}

async function renderPdf(file: Blob, host: HTMLElement) {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const task = pdfjs.getDocument({ data: await file.arrayBuffer() });
  const pdf = await task.promise;
  const shown = Math.min(pdf.numPages, MAX_PAGES);
  for (let number = 1; number <= shown; number++) {
    const page = await pdf.getPage(number);
    const canvas = element('canvas', 'preview-page');
    const viewport = page.getViewport({ scale: 1600 / page.getViewport({ scale: 1 }).width });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', `Page ${number}`);
    await page.render({ canvas, viewport }).promise;
    host.append(canvas);
  }
  if (shown < pdf.numPages) host.append(note(`${shown} premières pages sur ${pdf.numPages}.`));
  await task.destroy();
}

const MAX_PAGES = 40;
const MAX_ROWS = 300;
const MAX_COLUMNS = 40;
const note = (text: string) => element('p', 'preview-note', text);

async function renderWorkbook(file: Blob, host: HTMLElement) {
  const [{ default: ExcelJS }, { format }] = await Promise.all([import('exceljs'), import('numfmt')]);
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await file.arrayBuffer());
  const sheets = workbook.worksheets.filter((sheet) => sheet.state === 'visible');
  const area = element('div', 'preview-scroll');
  const tabs = element('div', 'preview-sheets');

  const show = (index: number) => {
    area.replaceChildren(...sheetTable(sheets[index], format));
    [...tabs.children].forEach((tab, i) => tab.setAttribute('aria-pressed', String(i === index)));
  };
  sheets.forEach((sheet, index) => {
    const tab = element('button', '', sheet.name);
    tab.type = 'button';
    tab.onclick = () => show(index);
    tabs.append(tab);
  });
  host.append(area, tabs);
  if (sheets.length > 0) show(0);
}

type NumberFormatter = typeof import('numfmt').format;

function cellText(cell: Cell, format: NumberFormatter): string {
  const value = cell.type === 6 /* formule */ ? cell.result : cell.value;
  if (value === undefined && cell.formula) return `=${cell.formula}`;
  if (typeof value === 'number' || value instanceof Date) {
    const pattern = cell.numFmt || (value instanceof Date ? 'dd/mm/yyyy' : 'General');
    return format(pattern, value, { locale: 'fr', throws: false, ignoreTimezone: true });
  }
  if (typeof value === 'boolean') return value ? 'VRAI' : 'FAUX';
  return value && typeof value === 'object' && 'error' in value ? String(value.error) : cell.text;
}

function sheetTable(sheet: Worksheet, format: NumberFormatter): HTMLElement[] {
  const table = element('table', 'preview-table');
  const rows = Math.min(sheet.rowCount, MAX_ROWS);
  const columns = Math.min(sheet.columnCount, MAX_COLUMNS);
  const cut = rows < sheet.rowCount || columns < sheet.columnCount;

  const head = table.createTHead().insertRow();
  head.append(element('th'));
  for (let c = 1; c <= columns; c++) {
    const th = element('th', '', sheet.getColumn(c).letter);
    th.style.minWidth = `${Math.round((sheet.getColumn(c).width ?? 10) * 7.5)}px`;
    head.append(th);
  }

  const body = table.createTBody();
  for (let r = 1; r <= rows; r++) {
    const line = body.insertRow();
    line.append(element('th', '', String(r)));
    for (let c = 1; c <= columns; c++) {
      const cell = sheet.getCell(r, c);
      if (cell.isMerged && cell.master.address !== cell.address) continue;
      const td = line.appendChild(element('td', '', cellText(cell, format)));
      if (cell.isMerged) {
        while (c + td.colSpan <= columns && sheet.getCell(r, c + td.colSpan).master === cell) td.colSpan++;
        while (r + td.rowSpan <= rows && sheet.getCell(r + td.rowSpan, c).master === cell) td.rowSpan++;
      }
      styleCell(td, cell);
    }
  }
  return cut ? [table, note(`Aperçu limité à ${rows} lignes et ${columns} colonnes.`)] : [table];
}

const color = (argb?: string) => (argb?.length === 8 ? `#${argb.slice(2)}` : '');

function styleCell(td: HTMLElement, { font, fill, alignment, type }: Cell) {
  if (font?.bold) td.style.fontWeight = '700';
  if (font?.italic) td.style.fontStyle = 'italic';
  td.style.color = color(font?.color?.argb);
  if (fill?.type === 'pattern' && fill.pattern === 'solid') {
    td.style.backgroundColor = color(fill.fgColor?.argb);
  }
  const isNumber = type === 2 || type === 4 || type === 6; // nombre, date, formule
  const horizontal = alignment?.horizontal;
  td.style.textAlign =
    horizontal === 'center' || horizontal === 'right' || horizontal === 'left'
      ? horizontal
      : isNumber
        ? 'right'
        : '';
  if (alignment?.wrapText) td.style.whiteSpace = 'pre-wrap';
}

function renderCsv(text: string, host: HTMLElement) {
  const rows = parseCsv(text.replace(/^\uFEFF/, ''));
  const table = element('table', 'preview-table');
  for (const row of rows.slice(0, MAX_ROWS)) {
    const line = table.insertRow();
    for (const value of row) line.append(element('td', '', value));
  }
  const area = host.appendChild(element('div', 'preview-scroll'));
  area.append(table);
  if (rows.length > MAX_ROWS) area.append(note(`${MAX_ROWS} premières lignes sur ${rows.length}.`));
}

export function parseCsv(text: string): string[][] {
  const firstLine = text.slice(0, text.search(/\r?\n|$/));
  const separator = [';', '\t', ','].find((candidate) => firstLine.includes(candidate)) ?? ',';
  const rows: string[][] = [[]];
  let value = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') value += text[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator || char === '\n') {
      rows[rows.length - 1].push(value.replace(/\r$/, ''));
      value = '';
      if (char === '\n') rows.push([]);
    } else value += char;
  }
  rows[rows.length - 1].push(value);
  return rows.filter((row) => row.some(Boolean));
}

/** Page isolée : `sandbox` vide interdit scripts, formulaires et accès à la session. */
function renderPage(html: string, host: HTMLElement) {
  const frame = element('iframe', 'preview-frame');
  frame.setAttribute('sandbox', '');
  frame.title = 'Aperçu';
  frame.srcdoc = html;
  host.append(frame);
}

function renderText(text: string, host: HTMLElement) {
  host.append(element('pre', 'preview-text', text));
}
