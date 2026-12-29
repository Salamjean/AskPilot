import JSZip from 'jszip';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import { createRequire } from 'node:module';
import type { OutputFormat } from '../../documents/formats.js';
import { type Block, boldParts, type Content, type Picture, type Slide } from './content.js';
import { createWorkbook, saveWorkbook, toCsv } from './workbook.js';

type Pictures = Map<string, Picture>;

const require = createRequire(import.meta.url);

/** Partie du contenu dont chaque format a besoin. */
export const SECTION: Record<OutputFormat, 'document' | 'sheets' | 'slides'> = {
  docx: 'document',
  pdf: 'document',
  html: 'document',
  md: 'document',
  txt: 'document',
  xlsx: 'sheets',
  csv: 'sheets',
  pptx: 'slides',
};

export async function render(
  format: OutputFormat,
  title: string,
  content: Content,
  pictures: Pictures,
): Promise<Buffer> {
  const { document = [], sheets = [], slides = [], accent } = content;
  switch (format) {
    case 'docx':
      return toDocx(title, document, accent, pictures);
    case 'pdf':
      return toPdf(title, document, accent, pictures);
    case 'html':
      return Buffer.from(toHtml(title, document, accent, pictures));
    case 'md':
      return Buffer.from(toMarkdown(document));
    case 'txt':
      return Buffer.from(toText(document));
    case 'xlsx':
      return saveWorkbook(createWorkbook(sheets, accent));
    case 'csv':
      return toCsv(sheets[0]);
    case 'pptx':
      return toPptx(title, slides, accent, pictures);
  }
}

/** Réduit une image à la place disponible sans la déformer. */
function fit({ width, height }: Picture, maxWidth: number, maxHeight: number) {
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const isNumeric = (value: string) => /^[-+]?[\d\s\u00a0\u202f.,]+(\s?(%|€|\$|F\s?CFA|FCFA|XOF))?$/i.test(value.trim()) && /\d/.test(value);

function toDocx(title: string, blocks: Block[], accent: string, pictures: Pictures): Promise<Buffer> {
  const runs = (value: string, options: { bold?: boolean; color?: string } = {}) =>
    value.split('\n').flatMap((line, index) =>
      boldParts(line).map(
        (part, position) =>
          new TextRun({ text: part.text, bold: part.bold || options.bold, color: options.color, break: index > 0 && position === 0 ? 1 : 0 }),
      ),
    );
  const HEADINGS = { 1: HeadingLevel.HEADING_1, 2: HeadingLevel.HEADING_2, 3: HeadingLevel.HEADING_3 };
  const border = { style: BorderStyle.SINGLE, size: 4, color: 'BFC5CD' };
  const borders = { top: border, bottom: border, left: border, right: border };
  let numbered = 0;

  const children = blocks.flatMap((block): (Paragraph | Table)[] => {
    switch (block.type) {
      case 'heading':
        return [new Paragraph({ heading: HEADINGS[block.level], children: runs(block.text) })];
      case 'paragraph':
        return [
          new Paragraph({
            alignment: { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }[block.align ?? 'left'],
            children: runs(block.text),
          }),
        ];
      case 'list': {
        // Chaque liste numérotée repart de 1.
        const numbering = block.ordered ? { reference: 'numbers', level: 0, instance: ++numbered } : undefined;
        return block.items.map(
          (item) => new Paragraph({ numbering, bullet: block.ordered ? undefined : { level: 0 }, spacing: { after: 60 }, children: runs(item) }),
        );
      }
      case 'table': {
        const columns = Math.max(block.header.length, block.rows[0]?.length ?? 0);
        const width = Math.floor(9638 / columns);
        const row = (cells: string[], header: boolean) =>
          new TableRow({
            tableHeader: header,
            cantSplit: true,
            children: cells.map(
              (cell) =>
                new TableCell({
                  borders,
                  width: { size: width, type: WidthType.DXA },
                  margins: { top: 60, bottom: 60, left: 100, right: 100 },
                  shading: header ? { type: ShadingType.CLEAR, fill: accent, color: 'auto' } : undefined,
                  children: [
                    new Paragraph({
                      spacing: { after: 0 },
                      alignment: !header && isNumeric(cell) ? AlignmentType.RIGHT : AlignmentType.LEFT,
                      children: runs(cell, header ? { bold: true, color: 'FFFFFF' } : {}),
                    }),
                  ],
                }),
            ),
          });
        return [
          new Table({
            width: { size: width * columns, type: WidthType.DXA },
            columnWidths: Array<number>(columns).fill(width),
            rows: [...(block.header.length > 0 ? [row(block.header, true)] : []), ...block.rows.map((cells) => row(cells, false))],
          }),
          new Paragraph({ children: [] }),
        ];
      }
      case 'image': {
        const picture = pictures.get(block.file);
        if (!picture) return [];
        return [new Paragraph({ children: [new ImageRun({ type: picture.type, data: picture.data, transformation: fit(picture, 600, 400) })] })];
      }
      case 'pageBreak':
        return [new Paragraph({ pageBreakBefore: true, children: [] })];
    }
  });

  const heading = (size: number, before: number) => ({
    run: { size, bold: true, color: accent, font: 'Calibri' },
    paragraph: { spacing: { before, after: 120 }, keepNext: true },
  });
  return Packer.toBuffer(
    new Document({
      title,
      creator: 'AskPilot',
      styles: {
        default: {
          document: { run: { font: 'Calibri', size: 22, language: { value: 'fr-FR' } }, paragraph: { spacing: { after: 140, line: 276 } } },
          heading1: heading(34, 320),
          heading2: heading(27, 260),
          heading3: heading(23, 200),
        },
      },
      numbering: {
        config: [
          {
            reference: 'numbers',
            levels: [{ level: 0, format: LevelFormat.DECIMAL, text: '%1.', alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 720, hanging: 360 } } } }],
          },
        ],
      },
      sections: [
        {
          // A4, marges de 2 cm
          properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, right: 1134, bottom: 1134, left: 1134 } } },
          footers: {
            default: new Footer({
              children: [new Paragraph({ alignment: AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT, ' / ', PageNumber.TOTAL_PAGES], size: 18, color: '7A8494' })] })],
            }),
          },
          children,
        },
      ],
    }),
  );
}

interface PdfMake {
  fonts: unknown;
  setUrlAccessPolicy(policy: () => boolean): void;
  setLocalAccessPolicy(policy: (path: string) => boolean): void;
  createPdf(definition: object): { getBuffer(): Promise<Buffer> };
}
let pdfmake: PdfMake | undefined;

function loadPdfmake(): PdfMake {
  if (pdfmake) return pdfmake;
  const library = require('pdfmake') as PdfMake;
  const fonts = require('pdfmake/fonts/Roboto.js') as { Roboto: Record<string, string> };
  library.fonts = fonts;
  // Le contenu vient d'une IA : il ne doit faire lire ni adresse web ni fichier du serveur.
  const allowed = new Set(Object.values(fonts.Roboto));
  library.setUrlAccessPolicy(() => false);
  library.setLocalAccessPolicy((path) => allowed.has(path));
  return (pdfmake = library);
}

function toPdf(title: string, blocks: Block[], accent: string, pictures: Pictures): Promise<Buffer> {
  const color = `#${accent}`;
  const runs = (value: string) => boldParts(value).map(({ text, bold }) => ({ text, bold }));
  const content = blocks.flatMap((block, index): object[] => {
    switch (block.type) {
      case 'heading':
        return [{ text: runs(block.text), style: `h${block.level}`, headlineLevel: block.level }];
      case 'paragraph':
        return [{ text: runs(block.text), alignment: block.align ?? 'left', margin: [0, 0, 0, 8] }];
      case 'list':
        return [{ [block.ordered ? 'ol' : 'ul']: block.items.map((item) => ({ text: runs(item), margin: [0, 0, 0, 3] })), margin: [0, 0, 0, 8] }];
      case 'table': {
        const columns = Math.max(block.header.length, block.rows[0]?.length ?? 0);
        const header = block.header.map((cell) => ({ text: runs(cell), bold: true, color: '#ffffff', fillColor: color }));
        const rows = block.rows.map((row) => row.map((cell) => ({ text: runs(cell), alignment: isNumeric(cell) ? 'right' : 'left' })));
        return [
          {
            table: { headerRows: header.length > 0 ? 1 : 0, dontBreakRows: true, widths: Array<string>(columns).fill('*'), body: header.length > 0 ? [header, ...rows] : rows },
            layout: { hLineColor: () => '#bfc5cd', vLineColor: () => '#bfc5cd', hLineWidth: () => 0.6, vLineWidth: () => 0.6 },
            fontSize: columns > 6 ? 8 : 10,
            margin: [0, 2, 0, 12],
          },
        ];
      }
      case 'image': {
        const picture = pictures.get(block.file);
        if (!picture) return [];
        const mime = picture.type === 'png' ? 'png' : 'jpeg';
        return [{ image: `data:image/${mime};base64,${picture.data.toString('base64')}`, width: fit(picture, 480, 320).width, margin: [0, 0, 0, 8] }];
      }
      case 'pageBreak':
        return index === blocks.length - 1 ? [] : [{ text: '', pageBreak: 'after' }];
    }
  });
  return loadPdfmake()
    .createPdf({
      info: { title },
      pageSize: 'A4',
      pageMargins: [56, 56, 56, 56],
      content,
      footer: (page: number, count: number) => ({ text: `${page} / ${count}`, alignment: 'center', color: '#7a8494', fontSize: 9, margin: [0, 20, 0, 0] }),
      defaultStyle: { font: 'Roboto', fontSize: 11, lineHeight: 1.25 },
      styles: {
        h1: { fontSize: 19, bold: true, color, margin: [0, 10, 0, 8] },
        h2: { fontSize: 15, bold: true, color, margin: [0, 10, 0, 6] },
        h3: { fontSize: 12, bold: true, color, margin: [0, 8, 0, 4] },
      },
      // Un titre ne reste pas seul en bas de page.
      pageBreakBefore: (node: { headlineLevel?: number }, { getFollowingNodesOnPage }: { getFollowingNodesOnPage(): unknown[] }) =>
        Boolean(node.headlineLevel) && getFollowingNodesOnPage().length === 0,
    })
    .getBuffer();
}

const escapeHtml = (value: string) =>
  value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]!);

function toHtml(title: string, blocks: Block[], accent: string, pictures: Pictures): string {
  const inline = (value: string) =>
    boldParts(value)
      .map(({ text, bold }) => (bold ? `<strong>${escapeHtml(text)}</strong>` : escapeHtml(text)))
      .join('')
      .replaceAll('\n', '<br>');
  const row = (cells: string[], tag: string) => `<tr>${cells.map((cell) => `<${tag}>${inline(cell)}</${tag}>`).join('')}</tr>`;
  const body = blocks.map((block) => {
    switch (block.type) {
      case 'heading':
        return `<h${block.level}>${inline(block.text)}</h${block.level}>`;
      case 'paragraph':
        return `<p${block.align ? ` style="text-align:${block.align}"` : ''}>${inline(block.text)}</p>`;
      case 'list': {
        const tag = block.ordered ? 'ol' : 'ul';
        return `<${tag}>${block.items.map((item) => `<li>${inline(item)}</li>`).join('')}</${tag}>`;
      }
      case 'table':
        return `<div class="table"><table>${block.header.length > 0 ? `<thead>${row(block.header, 'th')}</thead>` : ''}<tbody>${block.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>`;
      case 'image': {
        const picture = pictures.get(block.file);
        return picture ? `<img alt="" src="data:image/${picture.type === 'png' ? 'png' : 'jpeg'};base64,${picture.data.toString('base64')}">` : '';
      }
      case 'pageBreak':
        return '<hr>';
    }
  });
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(title)}</title>
<style>
body{font:16px/1.6 system-ui,sans-serif;color:#1f2937;max-width:800px;margin:0 auto;padding:40px 20px}
h1,h2,h3{color:#${accent};line-height:1.25}
.table{overflow-x:auto}table{border-collapse:collapse;width:100%}
th,td{border:1px solid #bfc5cd;padding:8px 10px;text-align:left}th{background:#${accent};color:#fff}
img{max-width:100%}hr{border:0;border-top:1px solid #bfc5cd;margin:32px 0}
</style>
</head>
<body>
${body.join('\n')}
</body>
</html>
`;
}

function toMarkdown(blocks: Block[]): string {
  const cell = (value: string) => value.replaceAll('|', '\\|').replaceAll('\n', '<br>');
  const row = (cells: string[]) => `| ${cells.map(cell).join(' | ')} |`;
  return `${blocks
    .map((block) => {
      switch (block.type) {
        case 'heading':
          return `${'#'.repeat(block.level)} ${block.text}`;
        case 'paragraph':
          return block.text;
        case 'list':
          return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${item}`).join('\n');
        case 'table': {
          const header = block.header.length > 0 ? block.header : block.rows[0].map(() => '');
          return [row(header), row(header.map(() => '---')), ...block.rows.map(row)].join('\n');
        }
        case 'image':
          return '';
        case 'pageBreak':
          return '---';
      }
    })
    .filter(Boolean)
    .join('\n\n')}\n`;
}

function toText(blocks: Block[]): string {
  return `${blocks
    .map((block) => {
      switch (block.type) {
        case 'heading':
          return block.level === 1 ? `${block.text}\n${'='.repeat(Math.min(60, block.text.length))}` : block.text;
        case 'paragraph':
          return block.text;
        case 'list':
          return block.items.map((item, index) => `${block.ordered ? `${index + 1}.` : '-'} ${item}`).join('\n');
        case 'table':
          return [block.header, ...block.rows].filter((cells) => cells.length > 0).map((cells) => cells.join('\t')).join('\n');
        case 'image':
        case 'pageBreak':
          return '';
      }
    })
    .filter(Boolean)
    .join('\n\n')
    .replaceAll('**', '')}\n`;
}

async function toPptx(title: string, slides: Slide[], accent: string, pictures: Pictures): Promise<Buffer> {
  const { default: PptxGen } = (await import('pptxgenjs')) as unknown as { default: new () => import('pptxgenjs').default };
  const pptx = new PptxGen();
  pptx.layout = 'LAYOUT_WIDE'; // 13,33 × 7,5 pouces
  pptx.title = title;
  pptx.theme = { headFontFace: 'Calibri', bodyFontFace: 'Calibri' };
  const plain = (value: string) => value.replaceAll('**', '');

  slides.forEach((content, index) => {
    const slide = pptx.addSlide();
    if (content.notes) slide.addNotes(content.notes);
    const isCover = index === 0 && !content.table && !content.chart && content.bullets.length === 0;
    if (isCover) {
      slide.background = { color: accent };
      slide.addText(plain(content.title), { x: 0.9, y: 2.2, w: 11.5, h: 1.7, fontSize: 42, bold: true, color: 'FFFFFF', valign: 'bottom', fit: 'shrink' });
      if (content.text) slide.addText(plain(content.text), { x: 0.9, y: 4.1, w: 11.5, h: 1.2, fontSize: 20, color: 'FFFFFF', valign: 'top' });
      return;
    }
    slide.addText(plain(content.title), { x: 0.6, y: 0.4, w: 12.1, h: 0.9, fontSize: 28, bold: true, color: accent, valign: 'middle', fit: 'shrink' });
    slide.addShape('rect', { x: 0.6, y: 1.35, w: 0.9, h: 0.06, fill: { color: accent }, line: { color: accent, width: 0 } });

    const picture = content.image ? pictures.get(content.image) : undefined;
    const lines = [...(content.text ? [content.text] : []), ...content.bullets];
    const hasVisual = Boolean(content.table || content.chart || picture);
    // Texte à gauche et visuel à droite quand il y a les deux.
    const visual = lines.length > 0 ? { x: 6.9, y: 1.7, w: 5.8, h: 5 } : { x: 0.6, y: 1.7, w: 12.1, h: 5 };
    if (lines.length > 0) {
      slide.addText(
        lines.map((line, position) => ({
          text: plain(line),
          options: { bullet: content.text && position === 0 ? false : { indent: 18 }, breakLine: true, paraSpaceAfter: 9 },
        })),
        { x: 0.6, y: 1.7, w: hasVisual ? 6 : 12.1, h: 5, fontSize: lines.length > 7 ? 16 : 20, color: '2B3440', valign: 'top', fit: 'shrink' },
      );
    }
    if (content.chart) {
      const { type, labels, series } = content.chart;
      slide.addChart(type as 'bar', series.map(({ name, values }) => ({ name, labels, values })), {
        ...visual,
        chartColors: [accent, 'ED7D31', 'A5A5A5', 'FFC000', '5B9BD5', '70AD47'],
        showLegend: series.length > 1 || type === 'pie',
        legendPos: 'b',
        showValue: type !== 'line',
      });
    } else if (content.table) {
      const { header, rows } = content.table;
      const small = rows.length > 8 || (header.length || rows[0]?.length || 0) > 5;
      slide.addTable(
        [
          ...(header.length > 0 ? [header.map((cell) => ({ text: plain(cell), options: { bold: true, color: 'FFFFFF', fill: { color: accent } } }))] : []),
          ...rows.map((row) => row.map((cell) => ({ text: plain(cell), options: { align: isNumeric(cell) ? ('right' as const) : ('left' as const) } }))),
        ],
        { x: visual.x, y: visual.y, w: visual.w, fontSize: small ? 11 : 14, border: { type: 'solid', pt: 0.75, color: 'BFC5CD' }, autoPage: true, autoPageRepeatHeader: true },
      );
    } else if (picture) {
      const scale = Math.min(visual.w / picture.width, visual.h / picture.height);
      slide.addImage({
        data: `data:image/${picture.type === 'png' ? 'png' : 'jpeg'};base64,${picture.data.toString('base64')}`,
        x: visual.x,
        y: visual.y,
        w: picture.width * scale,
        h: picture.height * scale,
      });
    }
  });
  return repairSlides((await pptx.write({ outputType: 'nodebuffer' })) as Buffer);
}

/**
 * Corrige deux écarts de pptxgenjs que l'aperçu du navigateur ne supporte pas : des masques déclarés
 * sans exister, et les étiquettes des graphiques écrites en plusieurs niveaux même s'il n'y en a qu'un.
 */
async function repairSlides(file: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(file);
  const types = await zip.file('[Content_Types].xml')!.async('text');
  zip.file(
    '[Content_Types].xml',
    types.replace(/<Override PartName="\/([^"]+)"[^>]*\/>/g, (part, path: string) => (zip.file(path) ? part : '')),
  );
  for (const chart of zip.file(/^ppt\/charts\/chart\d+\.xml$/)) {
    const xml = await chart.async('text');
    zip.file(chart.name, xml.replace(/<\/?c:lvl>/g, '').replaceAll('c:multiLvlStr', 'c:str'));
  }
  return zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
}
