import { Check, FileWarning, Pencil } from 'lucide-react';
import { motion } from 'motion/react';
import type { ReactNode } from 'react';
import type { Doc } from '../lib/api';
import { FORMATS } from '../lib/format';
import { Sheet } from './Sheet';

/** Étapes d'une demande pas encore livrée. */
export function ProgressSteps({ waiting }: { waiting: boolean }) {
  const steps = [
    'Demande reçue',
    waiting ? 'En attente de son tour' : "Rédaction par l'IA",
    'Aperçu et téléchargement',
  ];
  return (
    <ol className="steps">
      {steps.map((label, index) => (
        <li
          key={index}
          className={['is-done', 'is-current', ''][index]}
          aria-current={index === 1 ? 'step' : undefined}
        >
          <span className="step-dot">
            {index === 0 && <Check size={14} strokeWidth={3} aria-label="Terminé" />}
            {index === 1 && (
              <motion.span
                className="step-pulse"
                animate={{ scale: [1, 1.8], opacity: [0.7, 0] }}
                transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
              />
            )}
          </span>
          {label}
        </li>
      ))}
    </ol>
  );
}

/** Occupe la place du futur aperçu : une page qui s'écrit. */
export function DraftPreview({ doc, children }: { doc: Doc; children?: ReactNode }) {
  return (
    <section className="draft">
      <ul className="draft-formats" aria-label="Types demandés">
        {FORMATS.filter(({ id }) => doc.formats.includes(id)).map(({ id, label }) => (
          <li key={id}>
            <Sheet name={id} /> {label}
          </li>
        ))}
      </ul>
      <div className="draft-desk" aria-hidden="true">
        <motion.div
          className="paper"
          initial={{ opacity: 0, y: 24 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        >
          <strong>{doc.title}</strong>
          <WritingLines paused={doc.status === 'pending'} />
        </motion.div>
      </div>
      {children && (
        <div className="preview-foot">
          <p className="preview-note">L'aperçu du document apparaîtra ici.</p>
          {children}
        </div>
      )}
    </section>
  );
}

export function Failure({ message, children }: { message: string | null; children: ReactNode }) {
  return (
    <section className="failure" role="alert">
      <motion.span
        className="failure-icon"
        initial={{ scale: 0.7 }}
        animate={{ scale: 1 }}
        transition={{ type: 'spring', stiffness: 400, damping: 14 }}
      >
        <FileWarning size={40} aria-hidden="true" />
      </motion.span>
      <h2>Le document n'a pas pu être produit</h2>
      <p className="prewrap">{message}</p>
      <div className="failure-actions">{children}</div>
    </section>
  );
}

/** Lignes de la page, en % : position, longueur, et intertitres en foncé. */
const LINES = [
  { top: 0, width: 100 },
  { top: 6.5, width: 94 },
  { top: 13, width: 62 },
  { top: 25, width: 38, heading: true },
  { top: 32.5, width: 100 },
  { top: 39, width: 91 },
  { top: 45.5, width: 97 },
  { top: 52, width: 48 },
  { top: 64, width: 30, heading: true },
  { top: 71.5, width: 96 },
  { top: 78, width: 100 },
  { top: 84.5, width: 72 },
];
/** Part du cycle réservée à chaque ligne ; le reste montre la page finie. */
const SLOT = 0.92 / LINES.length;
const WRITE = 0.82 * SLOT;
const CYCLE = { duration: 15, repeat: Infinity, ease: 'linear' as const };

function WritingLines({ paused }: { paused: boolean }) {
  return (
    <div className="paper-lines">
      {LINES.map(({ top, width, heading }, index) => (
        <span
          key={top}
          className={heading ? 'paper-line is-heading' : 'paper-line'}
          style={{ top: `${top}%`, width: `${width}%` }}
        >
          {!paused && (
            <motion.span
              initial={{ scaleX: 0 }}
              animate={{ scaleX: [0, 0, 1, 1, 0] }}
              transition={{ ...CYCLE, times: [0, index * SLOT, index * SLOT + WRITE, 0.99, 1] }}
            />
          )}
        </span>
      ))}
      {!paused && (
        <motion.span
          className="paper-pen"
          animate={{
            left: LINES.flatMap(({ width }) => ['0%', `${width}%`]).concat('0%'),
            top: LINES.flatMap(({ top }) => [`${top}%`, `${top}%`]).concat('0%'),
          }}
          transition={{
            ...CYCLE,
            times: LINES.flatMap((_, index) => [index * SLOT, index * SLOT + WRITE]).concat(1),
          }}
        >
          <Pencil size={22} />
        </motion.span>
      )}
    </div>
  );
}
