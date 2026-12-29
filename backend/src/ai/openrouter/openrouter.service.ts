import { Injectable, Logger } from '@nestjs/common';
import { imageSize } from 'image-size';
import { readFile } from 'node:fs/promises';
import { extractText } from 'unpdf';
import { OUTPUT_FORMATS, type OutputFormat } from '../../documents/formats.js';
import { type Content, parseCell, parseContent, type Picture } from '../files/content.js';
import { OfficeDocument, type TextEdit } from '../files/office-xml.js';
import { render, SECTION } from '../files/render.js';
import { type CellEdit, describeWorkbook, editWorkbook, openWorkbook, saveWorkbook } from '../files/workbook.js';
import {
  type DocumentGenerator,
  extensionOf,
  GenerationError,
  type GenerationInput,
  type GenerationResult,
  type InputFile,
} from '../types.js';
import { BadReplyError, OpenRouterClient } from './openrouter.client.js';
import { OPENROUTER_PROMPT } from './prompt.js';

interface SourceFile {
  id: string;
  file: InputFile;
  extension: string;
  content: Buffer;
  /** Texte montré à l'IA. */
  text: string;
}

const ROLE_LABELS = { template: 'MODÈLE', source: 'données', output: 'VERSION ACTUELLE' };
const TEXT_EXTENSIONS = ['txt', 'csv', 'md', 'html', 'htm', 'json', 'xml', 'tsv', 'yaml', 'yml', 'log', 'rtf'];
// Environ 40 000 jetons par fichier et 100 000 au total : tient dans les modèles gratuits.
const MAX_FILE_CHARS = 160_000;
const MAX_TOTAL_CHARS = 400_000;

/** Rédige avec les modèles gratuits d'OpenRouter ; les fichiers sont fabriqués ici, sur le serveur. */
@Injectable()
export class OpenRouterService implements DocumentGenerator {
  private readonly logger = new Logger(OpenRouterService.name);

  constructor(private readonly client: OpenRouterClient) {}

  async generate(input: GenerationInput): Promise<GenerationResult> {
    const previous = input.draft ? parseContent(input.draft) : undefined;
    const pictures = new Map<string, Picture>();
    const sources: SourceFile[] = [];
    for (const [index, file] of input.files.entries()) {
      const extension = extensionOf(file.name);
      const id = `F${index + 1}`;
      const content = await readFile(file.path);
      const format = OUTPUT_FORMATS.find((candidate) => candidate === extension);
      // Le contenu rédigé la fois précédente est plus précis que le texte extrait du fichier.
      const inDraft = file.role === 'output' && format && !isEditable(format) && previous?.[SECTION[format]];
      const full = inDraft ? 'Voir <contenu_actuel>.' : await this.describe(id, file, extension, content, pictures);
      sources.push({ id, file, extension, content, text: full });
    }
    // S'il n'y a pas la place pour tout, on coupe les données les plus anciennes en premier.
    let budget = MAX_TOTAL_CHARS;
    for (const source of [...sources].sort((a, b) => priority(a.file) - priority(b.file))) {
      const limit = Math.max(0, Math.min(MAX_FILE_CHARS, budget));
      if (source.text.length > limit) {
        source.text = `${source.text.slice(0, limit)}\n[… suite du fichier non montrée]`;
      }
      budget -= source.text.length;
    }

    return this.client.complete(
      [
        { role: 'system', content: OPENROUTER_PROMPT },
        { role: 'user', content: buildRequest(input, sources, previous) },
      ],
      (reply) => this.build(reply, input, sources, pictures, previous),
    );
  }

  private async describe(
    id: string,
    file: InputFile,
    extension: string,
    content: Buffer,
    pictures: Map<string, Picture>,
  ): Promise<string> {
    try {
      if (extension === 'docx' || extension === 'pptx') {
        return (await OfficeDocument.open(content, extension)).describe();
      }
      if (extension === 'xlsx') return describeWorkbook(await openWorkbook(content));
      if (extension === 'pdf') {
        const { text } = await extractText(new Uint8Array(content), { mergePages: true });
        return text.trim() || '[PDF sans texte, sans doute numérisé : contenu illisible pour toi]';
      }
      if (['png', 'jpg', 'jpeg'].includes(extension)) {
        const { width, height } = imageSize(content);
        pictures.set(id, { data: content, type: extension === 'png' ? 'png' : 'jpg', width, height });
        return `[Image de ${width} × ${height} pixels, utilisable avec "${id}"]`;
      }
      if (TEXT_EXTENSIONS.includes(extension) || file.mimeType.startsWith('text/')) {
        return content.toString('utf8').replace(/^\uFEFF/, '');
      }
    } catch (error) {
      this.logger.warn(`Fichier .${extension} illisible : ${(error as Error).message}`);
      if (file.role === 'template') {
        throw new GenerationError(`Le modèle « ${file.name} » est illisible. Enregistrez-le à nouveau puis réessayez.`);
      }
    }
    return '[Contenu illisible pour toi]';
  }

  /** Transforme la réponse de l'IA en fichiers. Une réponse inutilisable fait passer au modèle suivant. */
  private async build(
    reply: string,
    input: GenerationInput,
    sources: SourceFile[],
    pictures: Map<string, Picture>,
    previous: Content | undefined,
  ): Promise<GenerationResult> {
    const raw = parseJson(reply);
    const summary = typeof raw.message === 'string' ? raw.message.trim() : '';
    const content = parseContent(raw);
    const mustDeliver = input.addedFormats ?? (input.conversation ? [] : input.formats);
    const allowed = input.addedFormats ?? (input.conversation ? OUTPUT_FORMATS : input.formats);
    const orders = new Map<OutputFormat, Record<string, unknown>>();
    for (const item of Array.isArray(raw.files) ? raw.files : []) {
      const format = allowed.find((candidate) => candidate === item?.format);
      if (format) orders.set(format, item);
    }
    // Un format oublié dans "files" mais dont le contenu est là reste livrable.
    for (const format of mustDeliver) if (!orders.has(format)) orders.set(format, {});
    if (orders.size === 0) {
      if (!summary) throw new BadReplyError('ni fichier ni message');
      return { files: [], summary, draft: input.draft };
    }

    const accented = { ...content, accent: raw.accent ? content.accent : (previous?.accent ?? content.accent) };
    const edited = new Set<string>();
    const files: GenerationResult['files'] = [];
    for (const [format, order] of orders) {
      const base = sources.find(({ id, extension }) => id === order.from && extension === format);
      let bytes: Buffer;
      try {
        if (base && isEditable(format)) {
          bytes = await applyEdits(base.content, format, order.edits);
          edited.add(SECTION[format]);
        } else {
          if (!content[SECTION[format]]) throw new BadReplyError(`contenu absent pour .${format}`);
          bytes = await render(format, input.title, accented, pictures);
        }
      } catch (error) {
        if (error instanceof BadReplyError) throw error;
        throw new BadReplyError(`.${format} impossible à fabriquer (${(error as Error).message})`);
      }
      files.push({ name: fileName(format, input, sources), format, content: bytes });
    }

    // Un fichier modifié directement rend l'ancien contenu rédigé périmé.
    const keep = <K extends 'document' | 'sheets' | 'slides'>(section: K) =>
      content[section] ?? (edited.has(section) ? undefined : previous?.[section]);
    const draft: Content = {
      accent: accented.accent,
      document: keep('document'),
      sheets: keep('sheets'),
      slides: keep('slides'),
    };
    return { files, summary, draft };
  }
}

const priority = ({ role, isNew }: InputFile) => (isNew ? 0 : role === 'output' ? 1 : role === 'template' ? 2 : 3);

const isEditable = (format: OutputFormat): format is 'docx' | 'pptx' | 'xlsx' =>
  format === 'docx' || format === 'pptx' || format === 'xlsx';

function parseJson(reply: string): Record<string, any> {
  const clean = reply.replace(/<think>[^]*?<\/think>/g, '');
  const json = clean.slice(clean.indexOf('{'), clean.lastIndexOf('}') + 1);
  try {
    const value = JSON.parse(json);
    if (value && typeof value === 'object') return value;
  } catch {
    // traité juste après
  }
  throw new BadReplyError('réponse qui n’est pas du JSON');
}

async function applyEdits(content: Buffer, format: 'docx' | 'pptx' | 'xlsx', raw: unknown): Promise<Buffer> {
  const edits: Record<string, unknown>[] = Array.isArray(raw) ? raw.filter((edit) => edit && typeof edit === 'object') : [];
  let ignored: number;
  let result: Buffer;
  if (format === 'xlsx') {
    const workbook = await openWorkbook(content);
    const cells: CellEdit[] = edits.map(({ sheet, cell, value }) => ({
      sheet: String(sheet ?? workbook.worksheets[0]?.name ?? 'Feuille'),
      cell: String(cell ?? '').toUpperCase(),
      value: parseCell(value),
    }));
    ignored = editWorkbook(workbook, cells).length;
    result = await saveWorkbook(workbook);
  } else {
    const document = await OfficeDocument.open(content, format);
    const texts = edits.map((edit) => ({
      ...edit,
      id: String(edit.id),
      text: String(edit.text ?? ''),
      cells: Array.isArray(edit.cells) ? edit.cells.map((cell) => String(cell ?? '')) : [],
    })) as unknown as TextEdit[];
    ignored = document.apply(texts).length;
    result = await document.save();
  }
  if (ignored > edits.length / 3) throw new BadReplyError(`${ignored} modifications sur ${edits.length} sans repère valable`);
  return result;
}

function fileName(format: OutputFormat, { title }: GenerationInput, sources: SourceFile[]): string {
  const current = sources.filter(({ file }) => file.role === 'output');
  const same = current.find(({ extension }) => extension === format);
  if (same) return same.file.name;
  const stem = current[0] ? current[0].file.name.replace(/\.[^.]+$/, '') : title;
  return `${stem.replace(/[<>:"/\\|?*\p{Cc}]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 120) || 'Document'}.${format}`;
}

function buildRequest(
  { title, instructions, formats, addedFormats, conversation }: GenerationInput,
  sources: SourceFile[],
  draft: Content | undefined,
): string {
  const names = (list: OutputFormat[]) => list.map((format) => `.${format}`).join(', ');
  const parts = [
    `<titre>${title}</titre>`,
    `<formats>${names(formats)}</formats>`,
    ...(addedFormats ? [`<formats_a_ajouter>${names(addedFormats)}</formats_a_ajouter>`] : []),
    sources.length === 0
      ? '<fichiers>Aucun fichier fourni.</fichiers>'
      : sources
          .map(({ id, file, text }) => `<fichier id="${id}" nom="${file.name}" role="${ROLE_LABELS[file.role]}"${file.isNew ? ' joint="dernier message"' : ''}>\n${text}\n</fichier>`)
          .join('\n\n'),
    ...(draft ? [`<contenu_actuel>\n${JSON.stringify(draft).slice(0, MAX_FILE_CHARS)}\n</contenu_actuel>`] : []),
    `<demande>\n${instructions}\n</demande>`,
    ...(conversation ? [describeConversation(conversation)] : []),
  ];
  return parts.join('\n\n');
}

function describeConversation(messages: NonNullable<GenerationInput['conversation']>): string {
  const speakers = { user: 'Utilisateur', assistant: 'Toi', error: 'Échec technique' };
  const history = messages
    .slice(-31, -1)
    .map(({ role, content }) => `${speakers[role]} : ${content}`)
    .join('\n\n');
  return `<conversation>\n${history}\n</conversation>\n\n<amelioration>\n${messages.at(-1)?.content}\n</amelioration>`;
}
