import { Download } from 'lucide-react';
import { motion } from 'motion/react';
import { api, type DocFile } from '../lib/api';
import { formatSize } from '../lib/format';
import { Sheet } from './Sheet';

/** Fichiers à télécharger. */
export function FileList({ files }: { files: DocFile[] }) {
  if (files.length === 0) return null;
  return (
    <ul className="files">
      {files.map((file) => (
        <motion.li key={file.id} whileTap={{ scale: 0.98 }}>
          <a href={api.fileUrl(file.id)} download={file.name}>
            <Sheet name={file.name} />
            <span className="file-name">
              {file.name}
              {file.kind === 'template' && <small> Modèle</small>}
            </span>
            <small>{formatSize(file.size)}</small>
            <Download size={18} aria-label="Télécharger" />
          </a>
        </motion.li>
      ))}
    </ul>
  );
}
