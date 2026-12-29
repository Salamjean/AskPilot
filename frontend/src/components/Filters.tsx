import { motion } from 'motion/react';

interface Props<T> {
  label: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}

/** Choix unique dans une rangée de boutons. */
export function Filters<T extends string | number>({ label, options, value, onChange }: Props<T>) {
  return (
    <div className="filters" role="group" aria-label={label}>
      {options.map((option) => (
        <motion.button
          key={option.value}
          type="button"
          className="filter"
          aria-pressed={option.value === value}
          whileTap={{ scale: 0.95 }}
          onClick={() => onChange(option.value)}
        >
          {option.value === value && (
            <motion.span
              layoutId={label}
              className="filter-marker"
              transition={{ type: 'spring', stiffness: 500, damping: 36 }}
            />
          )}
          <span>{option.label}</span>
        </motion.button>
      ))}
    </div>
  );
}
