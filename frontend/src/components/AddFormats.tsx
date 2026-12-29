import { Plus } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useRef, useState } from 'react';
import { useDismiss } from '../lib/useDismiss';
import { Button } from './Button';
import { ErrorMessage } from './ErrorMessage';
import { FormatPicker } from './FormatPicker';

interface Props {
  /** Types pas encore produits. */
  available: string[];
  /** Vrai pendant que l'IA travaille. */
  disabled: boolean;
  onAdd: (formats: string[]) => Promise<void>;
}

/** Bouton « Ajouter » : choisir d'autres types pour un document déjà livré. */
export function AddFormats({ available, disabled, onAdd }: Props) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useDismiss(open, useCallback(() => setOpen(false), []), root, trigger);

  const add = async () => {
    setBusy(true);
    setError(null);
    try {
      await onAdd(selected);
      setSelected([]);
      setOpen(false);
    } catch (cause) {
      setError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="add-formats" ref={root}>
      <motion.button
        ref={trigger}
        type="button"
        className="add-formats-trigger"
        whileTap={{ scale: 0.94 }}
        disabled={disabled}
        aria-expanded={open}
        aria-label="Ajouter un type de fichier"
        title={disabled ? "L'IA travaille, patientez" : 'Ajouter un type de fichier'}
        onClick={() => setOpen(!open)}
      >
        <Plus size={19} aria-hidden="true" /> <span>Ajouter</span>
      </motion.button>
      <AnimatePresence>
        {open && !disabled && (
          <motion.div
            className="add-formats-menu"
            initial={{ opacity: 0, y: -8, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.97 }}
            transition={{ duration: 0.15, ease: 'easeOut' }}
          >
            <strong>Quels types ajouter ?</strong>
            <FormatPicker available={available} selected={selected} onChange={setSelected} />
            <ErrorMessage message={error} />
            <Button onClick={add} disabled={busy || selected.length === 0}>
              {selected.length > 1 ? `Produire ces ${selected.length} fichiers` : 'Produire ce fichier'}
            </Button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
