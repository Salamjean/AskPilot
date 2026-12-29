import { Upload, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { type DragEvent, useRef, useState } from 'react';
import { addFiles, keyOf } from '../lib/files';
import { formatSize } from '../lib/format';
import { Sheet } from './Sheet';

interface Props {
  label: string;
  hint: string;
  files: File[];
  max: number;
  onChange: (files: File[]) => void;
  onError: (message: string | null) => void;
}

export function FilePicker({ label, hint, files, max, onChange, onError }: Props) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);

  const add = (list: FileList | null) => {
    if (!list?.length) return;
    const result = addFiles(files, list, max);
    onError(result.error);
    onChange(result.files);
  };

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setOver(false);
    add(event.dataTransfer.files);
  };

  return (
    <div>
      <motion.button
        type="button"
        className={`dropzone ${over ? 'is-over' : ''}`}
        whileTap={{ scale: 0.985 }}
        onClick={() => input.current?.click()}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={drop}
      >
        <motion.span animate={{ y: over ? -5 : 0 }} className="dropzone-icon">
          <Upload size={20} aria-hidden="true" />
        </motion.span>
        <span>
          <strong>{label}</strong>
          <small>{hint}</small>
        </span>
      </motion.button>
      <input
        ref={input}
        type="file"
        hidden
        multiple={max > 1}
        onChange={(event) => {
          add(event.target.files);
          event.target.value = '';
        }}
      />
      <ul className="picked">
        <AnimatePresence initial={false}>
          {files.map((file) => (
            <motion.li
              key={keyOf(file)}
              layout
              initial={{ opacity: 0, scale: 0.94 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, x: 24 }}
              transition={{ duration: 0.18 }}
            >
              <Sheet name={file.name} />
              <span className="file-name">{file.name}</span>
              <small>{formatSize(file.size)}</small>
              <motion.button
                type="button"
                className="icon-button"
                whileTap={{ scale: 0.8 }}
                aria-label={`Retirer ${file.name}`}
                onClick={() => onChange(files.filter((other) => other !== file))}
              >
                <X size={16} aria-hidden="true" />
              </motion.button>
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}
