import { DOMParser, type Document, type Element, type Node, XMLSerializer } from '@xmldom/xmldom';
import JSZip from 'jszip';

/** Modification d'un Word ou d'un PowerPoint existant, repérée par numéro de paragraphe. */
export type TextEdit =
  | { action: 'replace'; id: string; text: string }
  | { action: 'delete'; id: string }
  | { action: 'insertAfter'; id: string; text: string }
  | { action: 'copyRow'; id: string; cells: string[] }
  | { action: 'deleteRow'; id: string };

const TAGS = {
  docx: { paragraph: 'w:p', text: 'w:t', tab: 'w:tab', br: 'w:br', cell: 'w:tc', row: 'w:tr', table: 'w:tbl' },
  pptx: { paragraph: 'a:p', text: 'a:t', tab: 'a:tab', br: 'a:br', cell: 'a:tc', row: 'a:tr', table: 'a:tbl' },
};

interface Paragraph {
  id: string;
  node: Element;
  text: string;
  place: string;
}

const isElement = (node: Node | null): node is Element => node?.nodeType === 1;
const all = (root: Document | Element, tag: string) => [...root.getElementsByTagName(tag)] as Element[];

function closest(node: Node | null, tag: string): Element | null {
  for (let current = node; current; current = current.parentNode) {
    if (isElement(current) && current.nodeName === tag) return current;
  }
  return null;
}

/**
 * Ouvre un .docx ou .pptx, en liste les textes, et les modifie sans toucher au reste :
 * styles, logos, en-têtes et tableaux gardent leur apparence.
 */
export class OfficeDocument {
  private readonly parts = new Map<string, Document>();
  private readonly paragraphs = new Map<string, Paragraph>();
  /** Dernier élément ajouté après chaque repère, pour garder l'ordre des ajouts. */
  private readonly lastAdded = new Map<Element, Element>();

  private constructor(
    private readonly zip: JSZip,
    private readonly tags: (typeof TAGS)['docx'],
  ) {}

  static async open(content: Buffer, format: 'docx' | 'pptx'): Promise<OfficeDocument> {
    const zip = await JSZip.loadAsync(content);
    const office = new OfficeDocument(zip, TAGS[format]);
    const pattern =
      format === 'docx'
        ? /^word\/(header\d*|document|footer\d*)\.xml$/
        : /^ppt\/slides\/slide\d+\.xml$/;
    const rank = (path: string) =>
      format === 'docx'
        ? ['header', 'document', 'footer'].findIndex((name) => path.includes(name))
        : Number(path.match(/(\d+)\.xml$/)?.[1]);
    const paths = Object.keys(zip.files)
      .filter((path) => pattern.test(path))
      .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
    for (const path of paths) office.read(path, await zip.file(path)!.async('string'), format);
    return office;
  }

  /** Une ligne par paragraphe : « p12 [tableau 2, ligne 3, colonne 1] | texte ». */
  describe(): string {
    let place = '';
    return [...this.paragraphs.values()]
      .map(({ id, text, place: where }) => {
        const [part, cell = ''] = where.split('|');
        const title = part === place ? '' : `# ${part}\n`;
        place = part;
        return `${title}${id}${cell && ` [${cell}]`} | ${text}`;
      })
      .join('\n');
  }

  /** Applique les modifications et renvoie celles dont le repère n'existe pas. */
  apply(edits: TextEdit[]): TextEdit[] {
    return edits.filter((edit) => !this.applyOne(edit));
  }

  async save(): Promise<Buffer> {
    const serializer = new XMLSerializer();
    for (const [path, xml] of this.parts) this.zip.file(path, serializer.serializeToString(xml));
    return this.zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
  }

  private read(path: string, source: string, format: 'docx' | 'pptx') {
    const xml = new DOMParser().parseFromString(source, 'text/xml');
    this.parts.set(path, xml);
    const part =
      format === 'pptx'
        ? `Diapositive ${path.match(/\d+/)?.[0]}`
        : path.includes('header')
          ? 'En-tête'
          : path.includes('footer')
            ? 'Pied de page'
            : 'Document';
    const tables = all(xml, this.tags.table);
    for (const node of all(xml, this.tags.paragraph)) {
      // Copie de secours d'une zone de texte : elle suit la version principale.
      if (closest(node, 'mc:Fallback')) continue;
      const text = this.segments(node).map((segment) => segment.text).join('');
      const cell = closest(node, this.tags.cell);
      if (!text.trim() && !cell) continue;
      const id = `p${this.paragraphs.size + 1}`;
      const place = cell ? `${part}|${this.locate(cell, tables)}` : part;
      this.paragraphs.set(id, { id, node, text, place });
    }
  }

  private locate(cell: Element, tables: Element[]): string {
    const row = closest(cell, this.tags.row);
    const table = closest(cell, this.tags.table);
    const index = (parent: Element | null, child: Element | null, tag: string) =>
      [...(parent?.childNodes ?? [])].filter((node) => node.nodeName === tag).indexOf(child as Element) + 1;
    return `T${tables.indexOf(table!) + 1} L${index(table, row, this.tags.row)} C${index(row, cell, this.tags.cell)}`;
  }

  /** Morceaux de texte propres au paragraphe, sans ceux d'une zone de texte imbriquée. */
  private segments(paragraph: Element) {
    const { text, tab, br, paragraph: tag } = this.tags;
    const segments: { node: Element; text: string; fixed: boolean }[] = [];
    const visit = (node: Node) => {
      for (const child of [...node.childNodes]) {
        if (!isElement(child) || child.nodeName === tag) continue;
        if (child.nodeName === text) {
          segments.push({ node: child, text: child.textContent ?? '', fixed: false });
        } else if (child.nodeName === tab && child.parentNode?.nodeName === 'w:r') {
          segments.push({ node: child, text: '\t', fixed: true });
        } else if (child.nodeName === br) {
          segments.push({ node: child, text: '\n', fixed: true });
        } else visit(child);
      }
    };
    visit(paragraph);
    return segments;
  }

  /** Ne réécrit que la partie qui change : le gras d'un libellé voisin est conservé. */
  private setText(paragraph: Element, next: string) {
    const segments = this.segments(paragraph);
    const current = segments.map((segment) => segment.text).join('');
    if (current === next) return;
    const editable = segments.filter((segment) => !segment.fixed);
    if (editable.length === 0) {
      this.createRun(paragraph, next);
      return;
    }
    let start = 0;
    while (start < Math.min(current.length, next.length) && current[start] === next[start]) start++;
    let tail = 0;
    while (
      tail < Math.min(current.length, next.length) - start &&
      current[current.length - 1 - tail] === next[next.length - 1 - tail]
    ) {
      tail++;
    }
    const end = current.length - tail;
    const inserted = next.slice(start, next.length - tail).replace(/[\t\n]+/g, ' ');

    let offset = 0;
    const placed = segments.map((segment) => {
      const from = offset;
      offset += segment.text.length;
      return { ...segment, from, to: offset };
    });
    // Le nouveau texte prend le style du premier morceau remplacé, ou de celui où il s'insère.
    const host =
      placed.find(({ fixed, from, to }) => !fixed && to > start && from < end) ??
      placed.find(({ fixed, from, to }) => !fixed && from <= start && to >= start) ??
      placed.filter(({ fixed }) => !fixed).at(-1);
    for (const segment of placed) {
      const { node, text, fixed, from, to } = segment;
      if (fixed) {
        if (from >= start && to <= end) node.parentNode?.removeChild(node);
        continue;
      }
      const before = text.slice(0, Math.max(0, start - from));
      const after = text.slice(Math.max(0, end - from));
      const result = before + (segment === host ? inserted : '') + after;
      if (result !== text) this.write(node, result);
    }
  }

  private write(node: Element, text: string) {
    node.textContent = text;
    if (node.nodeName === 'w:t') node.setAttribute('xml:space', 'preserve');
  }

  private createRun(paragraph: Element, text: string) {
    const xml = paragraph.ownerDocument!;
    const prefix = this.tags.text.split(':')[0];
    const namespace = paragraph.namespaceURI;
    const run = xml.createElementNS(namespace, `${prefix}:r`);
    // Le style du paragraphe vide sert de style au texte.
    const properties = all(paragraph, prefix === 'w' ? 'w:rPr' : 'a:endParaRPr')[0];
    if (properties) {
      const copy = xml.createElementNS(namespace, `${prefix}:rPr`);
      for (const { name, value } of [...properties.attributes]) copy.setAttribute(name, value);
      for (const child of [...properties.childNodes]) copy.appendChild(child.cloneNode(true));
      run.appendChild(copy);
    }
    const node = xml.createElementNS(namespace, this.tags.text);
    run.appendChild(node);
    this.write(node, text);
    const end = [...paragraph.childNodes].find((child) => child.nodeName === 'a:endParaRPr') ?? null;
    paragraph.insertBefore(run, end);
  }

  private applyOne(edit: TextEdit): boolean {
    const target = this.paragraphs.get(edit.id);
    if (!target) return false;
    const { node } = target;
    switch (edit.action) {
      case 'replace': {
        this.setText(node, edit.text);
        this.syncFallback(node, target.text, edit.text);
        return true;
      }
      case 'delete':
        this.removeParagraph(node);
        this.syncFallback(node, target.text, '');
        return true;
      case 'insertAfter': {
        const copy = node.cloneNode(true) as Element;
        this.clean(copy);
        this.setText(copy, edit.text);
        this.insertAfter(node, copy);
        return true;
      }
      case 'copyRow': {
        const row = closest(node, this.tags.row);
        if (!row) return false;
        const copy = row.cloneNode(true) as Element;
        this.clean(copy);
        const cells = [...copy.childNodes].filter((child) => child.nodeName === this.tags.cell);
        cells.forEach((cell, index) => {
          const [first, ...others] = all(cell as Element, this.tags.paragraph);
          for (const other of others) other.parentNode?.removeChild(other);
          if (first) this.setText(first, edit.cells[index] ?? '');
        });
        this.insertAfter(row, copy);
        return true;
      }
      case 'deleteRow': {
        const row = closest(node, this.tags.row);
        const siblings = [...(row?.parentNode?.childNodes ?? [])].filter(
          (child) => child.nodeName === this.tags.row,
        );
        // Un tableau sans ligne rendrait le fichier illisible.
        if (!row || siblings.length < 2) return false;
        row.parentNode!.removeChild(row);
        return true;
      }
    }
  }

  private insertAfter(anchor: Element, added: Element) {
    const previous = this.lastAdded.get(anchor) ?? anchor;
    previous.parentNode?.insertBefore(added, previous.nextSibling);
    this.lastAdded.set(anchor, added);
  }

  /** Une copie ne doit reprendre ni identifiants, ni images, ni saut de section. */
  private clean(copy: Element) {
    for (const element of [copy, ...all(copy, '*')]) {
      element.removeAttribute('w14:paraId');
      element.removeAttribute('w14:textId');
    }
    for (const tag of ['w:drawing', 'w:pict', 'mc:AlternateContent', 'w:sectPr', 'w:bookmarkStart', 'w:bookmarkEnd', 'w:lastRenderedPageBreak']) {
      for (const element of all(copy, tag)) element.parentNode?.removeChild(element);
    }
  }

  private removeParagraph(node: Element) {
    const siblings = [...(node.parentNode?.childNodes ?? [])].filter(
      (child) => child.nodeName === this.tags.paragraph,
    );
    const carriesLayout =
      all(node, 'w:sectPr').length > 0 || all(node, 'w:drawing').length > 0 || all(node, 'w:pict').length > 0;
    // Une cellule ou une zone de texte doit garder au moins un paragraphe.
    if (carriesLayout || siblings.length < 2) this.setText(node, '');
    else node.parentNode!.removeChild(node);
  }

  private syncFallback(node: Element, before: string, after: string) {
    const alternate = closest(node, 'mc:AlternateContent');
    if (!alternate) return;
    for (const fallback of all(alternate, 'mc:Fallback')) {
      for (const twin of all(fallback, this.tags.paragraph)) {
        if (this.segments(twin).map((segment) => segment.text).join('') === before) this.setText(twin, after);
      }
    }
  }
}
