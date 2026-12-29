import { Download } from 'lucide-react';
import { motion } from 'motion/react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { api, type DocFile } from '../lib/api';
import { extensionOf, FORMATS } from '../lib/format';
import { renderPreview } from '../lib/preview';
import { AddFormats } from './AddFormats';
import { ErrorMessage } from './ErrorMessage';
import { Sheet } from './Sheet';

const rank = (file: DocFile) => FORMATS.findIndex(({ id }) => id === extensionOf(file.name));

interface Props {
  files: DocFile[];
  /** Vrai pendant que l'IA travaille. */
  working: boolean;
  onAddFormats: (formats: string[]) => Promise<void>;
  /** Placé sur la ligne de la note, sous l'aperçu. */
  children?: ReactNode;
}

/** Aperçu des fichiers produits : un onglet par type, l'ajout d'un type et le téléchargement. */
export function Preview({ files, working, onAddFormats, children }: Props) {
  const sorted = [...files].sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  const [chosen, setChosen] = useState(sorted[0].name);
  const [awaited, setAwaited] = useState<string[]>([]);
  const missing = FORMATS.map(({ id }) => id).filter(
    (id) => !files.some((file) => extensionOf(file.name) === id),
  );
  // Après une amélioration, le fichier change : on reste sur le même type.
  const current =
    // Un type tout juste ajouté s'affiche dès son arrivée.
    sorted.find((file) => awaited.includes(extensionOf(file.name))) ??
    sorted.find((file) => file.name === chosen) ??
    sorted.find((file) => extensionOf(file.name) === extensionOf(chosen)) ??
    sorted[0];

  const label = (file: DocFile) => {
    const alone = sorted.filter((other) => rank(other) === rank(file)).length === 1;
    return alone ? (FORMATS[rank(file)]?.label ?? file.name) : file.name;
  };

  return (
    <section className="preview" aria-label="Aperçu du document">
      <div className="preview-bar">
        <div className="preview-tabs">
          {sorted.map((file) => (
            <motion.button
              key={file.name}
              type="button"
              whileTap={{ scale: 0.95 }}
              aria-pressed={file === current}
              title={file.name}
              onClick={() => {
                setChosen(file.name);
                setAwaited([]);
              }}
            >
              {file === current && (
                <motion.span
                  layoutId="preview-marker"
                  className="preview-marker"
                  transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                />
              )}
              <Sheet name={file.name} />
              <span className="preview-label">{label(file)}</span>
            </motion.button>
          ))}
        </div>
        {missing.length > 0 && (
          <AddFormats
            available={missing}
            disabled={working}
            onAdd={async (formats) => {
              await onAddFormats(formats);
              setAwaited(formats);
            }}
          />
        )}
        <motion.a
          className="button button-primary"
          href={api.fileUrl(current.id)}
          download={current.name}
          whileTap={{ scale: 0.96 }}
        >
          <span className="button-content">
            <Download size={18} aria-hidden="true" /> Télécharger
          </span>
        </motion.a>
      </div>
      <FilePreview key={current.id} file={current} />
      <div className="preview-foot">
        <p className="preview-note">
          Aperçu simplifié : quelques détails de mise en page peuvent différer du fichier téléchargé.
        </p>
        {children}
      </div>
    </section>
  );
}

function FilePreview({ file }: { file: DocFile }) {
  const host = useRef<HTMLDivElement>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading');

  useEffect(() => {
    let cancelled = false;
    // Un conteneur par rendu : un aperçu abandonné en route n'écrit pas dans le suivant.
    const page = document.createElement('div');
    page.className = 'preview-content';
    host.current?.replaceChildren(page);
    api
      .fileContent(file.id)
      .then((blob) => renderPreview(blob, file.name, page))
      .then(() => !cancelled && setState('ready'))
      .catch((cause) => {
        console.error(cause);
        page.replaceChildren();
        if (!cancelled) setState('failed');
      });
    return () => {
      cancelled = true;
      page.remove();
    };
  }, [file.id, file.name]);

  return (
    <div className="preview-body" aria-busy={state === 'loading'}>
      {state === 'loading' && <p className="preview-loading">Ouverture de l'aperçu…</p>}
      {state === 'failed' && (
        <ErrorMessage message="L'aperçu n'a pas pu s'ouvrir. Téléchargez le fichier pour le consulter." />
      )}
      <motion.div ref={host} animate={{ opacity: state === 'ready' ? 1 : 0 }} transition={{ duration: 0.25 }} />
    </div>
  );
}
