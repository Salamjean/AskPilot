import { FilePlus2, Search } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorMessage } from '../components/ErrorMessage';
import { Sheet } from '../components/Sheet';
import { StatusTag } from '../components/StatusTag';
import { api, type Doc } from '../lib/api';
import { formatDate, formatDay, isRunning } from '../lib/format';
import { usePolling } from '../lib/usePolling';

const MAX_SHEETS = 3;
const anyRunning = (docs: Doc[]) => docs.some(isRunning);

const FILTERS: { label: string; matches: (doc: Doc) => boolean }[] = [
  { label: 'Tous', matches: () => true },
  { label: 'Prêts', matches: (doc) => doc.status === 'completed' },
  { label: 'En cours', matches: isRunning },
  { label: 'Échecs', matches: (doc) => doc.status === 'failed' },
];

/** Minuscules sans accents, pour que « resume » trouve « Résumé ». */
const simplify = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function DocumentsPage() {
  const { data: docs, error } = usePolling(api.documents, anyRunning);
  const [filter, setFilter] = useState(FILTERS[0]);
  const [search, setSearch] = useState('');

  const wanted = simplify(search.trim());
  const shown = docs?.filter((doc) => filter.matches(doc) && simplify(doc.title).includes(wanted));

  return (
    <div className="page library">
      <div className="library-head">
        <h1>Mes documents</h1>
        {docs && docs.length > 0 && <NewDocumentLink label="Nouveau document" />}
      </div>
      <ErrorMessage message={error?.message} />

      {docs?.length === 0 && (
        <div className="library-empty">
          <span className="library-empty-sheets" aria-hidden="true">
            <Sheet name="docx" />
            <Sheet name="pdf" />
            <Sheet name="xlsx" />
          </span>
          <h2>Aucun document pour le moment</h2>
          <p className="muted">Décrivez ce qu'il vous faut, l'IA s'occupe de la rédaction.</p>
          <NewDocumentLink label="Créer le premier" />
        </div>
      )}

      {docs && docs.length > 0 && (
        <div className="library-tools">
          <div className="filters" role="group" aria-label="Filtrer par état">
            {FILTERS.map((option) => (
              <motion.button
                key={option.label}
                type="button"
                className="filter"
                aria-pressed={option === filter}
                whileTap={{ scale: 0.95 }}
                onClick={() => setFilter(option)}
              >
                {option === filter && (
                  <motion.span
                    layoutId="filter-marker"
                    className="filter-marker"
                    transition={{ type: 'spring', stiffness: 500, damping: 36 }}
                  />
                )}
                <span>
                  {option.label} <small>{docs.filter(option.matches).length}</small>
                </span>
              </motion.button>
            ))}
          </div>
          <div className="search">
            <Search size={18} aria-hidden="true" />
            <input
              type="search"
              aria-label="Rechercher un document"
              placeholder="Rechercher un titre"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
        </div>
      )}

      {docs && docs.length > 0 && shown?.length === 0 && (
        <p className="library-none muted" role="status">
          Aucun document ne correspond.
        </p>
      )}

      <ul className="cards">
        <AnimatePresence mode="popLayout">
          {shown?.map((doc, index) => (
            <motion.li
              key={doc.id}
              layout
              initial={{ opacity: 0, y: 12 }}
              animate={{
                opacity: 1,
                y: 0,
                transition: { delay: Math.min(index, 8) * 0.03, duration: 0.22 },
              }}
              exit={{ opacity: 0, scale: 0.95, transition: { duration: 0.12 } }}
              whileTap={{ scale: 0.98 }}
            >
              <DocumentCard doc={doc} />
            </motion.li>
          ))}
        </AnimatePresence>
      </ul>
    </div>
  );
}

function DocumentCard({ doc }: { doc: Doc }) {
  const hidden = doc.formats.length - MAX_SHEETS;
  return (
    <Link to={`/documents/${doc.id}`} className="card">
      <span className="card-cover">
        {doc.formats.slice(0, MAX_SHEETS).map((format) => (
          <Sheet key={format} name={format} />
        ))}
        {hidden > 0 && <span className="card-more">+{hidden}</span>}
        {doc.status === 'processing' && (
          <span className="card-progress" aria-hidden="true">
            <motion.span
              animate={{ left: ['-40%', '100%'] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </span>
        )}
      </span>
      <span className="card-body">
        <strong>{doc.title}</strong>
        <span className="card-foot">
          <small title={formatDate(doc.createdAt)}>{formatDay(doc.createdAt)}</small>
          <StatusTag status={doc.status} />
        </span>
      </span>
    </Link>
  );
}

function NewDocumentLink({ label }: { label: string }) {
  return (
    <motion.span whileTap={{ scale: 0.96 }} className="new-link">
      <Link to="/" className="button button-primary">
        <FilePlus2 size={18} aria-hidden="true" /> {label}
      </Link>
    </motion.span>
  );
}
