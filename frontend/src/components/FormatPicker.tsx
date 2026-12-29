import { Check } from 'lucide-react';
import { motion } from 'motion/react';
import { FORMATS } from '../lib/format';
import { Sheet } from './Sheet';

interface Props {
  selected: string[];
  /** Types proposés ; tous par défaut. */
  available?: string[];
  onChange: (formats: string[]) => void;
}

export function FormatPicker({ selected, available, onChange }: Props) {
  const toggle = (id: string) =>
    onChange(selected.includes(id) ? selected.filter((other) => other !== id) : [...selected, id]);

  return (
    <div className="formats">
      {FORMATS.filter(({ id }) => available?.includes(id) ?? true).map(({ id, label }) => {
        const active = selected.includes(id);
        return (
          <motion.button
            key={id}
            type="button"
            className="format"
            aria-pressed={active}
            whileTap={{ scale: 0.93 }}
            onClick={() => toggle(id)}
          >
            <motion.span
              className="format-sheet"
              animate={active ? { y: -4, rotate: -5 } : { y: 0, rotate: 0 }}
              transition={{ type: 'spring', stiffness: 500, damping: 14 }}
            >
              <Sheet name={id} />
            </motion.span>
            {label}
            <motion.span
              className="format-check"
              initial={false}
              animate={{ scale: active ? 1 : 0 }}
              transition={{ type: 'spring', stiffness: 600, damping: 20 }}
            >
              <Check size={13} strokeWidth={3} aria-hidden="true" />
            </motion.span>
          </motion.button>
        );
      })}
    </div>
  );
}
