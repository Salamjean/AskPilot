import { extensionOf, FORMATS } from '../lib/format';

/** Petite feuille au coin plié, à la couleur du format. */
export function Sheet({ name }: { name: string }) {
  const extension = extensionOf(name) || name;
  const color = FORMATS.find((format) => format.id === extension)?.color ?? '#555f6d';
  return (
    <span className="sheet" style={{ color }} aria-hidden="true">
      <svg viewBox="0 0 36 44">
        <path d="M2 0h22l12 12v30a2 2 0 0 1-2 2H2a2 2 0 0 1-2-2V2a2 2 0 0 1 2-2z" fill="currentColor" />
        <path d="M24 0l12 12H24z" fill="#fff" fillOpacity=".45" />
      </svg>
      <span>{extension.slice(0, 4)}</span>
    </span>
  );
}
