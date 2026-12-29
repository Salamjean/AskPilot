import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useDismiss } from '../lib/useDismiss';
import { ContactPanel, EMPTY_MESSAGE } from './ContactPanel';

const TABS = [
  { id: 'home', label: 'Accueil' },
  { id: 'about', label: 'À propos' },
  { id: 'contact', label: 'Contact' },
] as const;
type Tab = (typeof TABS)[number]['id'];

/** Petite barre flottante de la page de connexion. Les informations s'ouvrent juste en dessous. */
export function SiteNav() {
  const [tab, setTab] = useState<Tab>('home');
  const [draft, setDraft] = useState(EMPTY_MESSAGE);
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => setTab('home'), []);
  useDismiss(tab !== 'home', close, root, trigger);

  return (
    <div className="site-nav" ref={root}>
      <nav aria-label="Informations sur AskPilot">
        {TABS.map(({ id, label }) => (
          <motion.button
            key={id}
            ref={id === tab ? trigger : undefined}
            type="button"
            whileTap={{ scale: 0.93 }}
            aria-expanded={id === 'home' ? undefined : id === tab}
            data-active={id === tab}
            onClick={() => {
              setTab(id === tab ? 'home' : id);
              if (id === 'home') navigate('/connexion');
            }}
          >
            {id === tab && (
              <motion.span
                layoutId="site-nav-marker"
                className="site-nav-marker"
                transition={{ type: 'spring', stiffness: 450, damping: 34 }}
              />
            )}
            <span>{label}</span>
          </motion.button>
        ))}
      </nav>
      <AnimatePresence mode="wait">
        {tab !== 'home' && (
          <motion.section
            key={tab}
            className="site-panel"
            aria-label={tab === 'about' ? 'À propos' : 'Contact'}
            initial={{ opacity: 0, y: -10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
          >
            {tab === 'about' ? <About /> : <ContactPanel draft={draft} onDraft={setDraft} />}
          </motion.section>
        )}
      </AnimatePresence>
    </div>
  );
}

function About() {
  return (
    <>
      <h2>À propos d'AskPilot</h2>
      <p>AskPilot rédige vos documents avec l'intelligence artificielle.</p>
      <ol>
        <li>Décrivez le document et joignez vos fichiers, avec un exemple à imiter si vous en avez un.</li>
        <li>Choisissez les types voulus : Word, Excel, PowerPoint, PDF et d'autres.</li>
        <li>Lisez l'aperçu, demandez des améliorations, puis téléchargez.</li>
      </ol>
      <p className="muted">L'IA peut se tromper : relisez le document avant de l'utiliser.</p>
    </>
  );
}
