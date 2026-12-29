import { motion } from 'motion/react';
import { Sheet } from './Sheet';

const FORMATS = ['docx', 'xlsx', 'pptx', 'pdf'];

/** Présentation du logiciel, à côté du formulaire de connexion. */
export function AboutCard() {
  return (
    <motion.section
      className="about-card"
      aria-labelledby="about-title"
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: 0.15, ease: 'easeOut' }}
    >
      <h2 id="about-title">Vos documents, rédigés par l'IA</h2>
      <p>
        Décrivez ce qu'il vous faut et ajoutez, si vous en avez un, un exemple à imiter. AskPilot
        prépare le fichier pendant que vous faites autre chose.
      </p>
      <div className="about-formats">
        {FORMATS.map((format, index) => (
          <motion.span
            key={format}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            whileTap={{ scale: 0.85, rotate: -8 }}
            transition={{ type: 'spring', stiffness: 400, damping: 18, delay: 0.3 + index * 0.07 }}
          >
            <Sheet name={format} />
          </motion.span>
        ))}
        <span>Word, Excel, PowerPoint, PDF et d'autres formats</span>
      </div>
    </motion.section>
  );
}
