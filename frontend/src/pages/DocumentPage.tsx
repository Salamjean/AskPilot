import { ArrowLeft, RotateCcw, Trash2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../components/Button';
import { Chat } from '../components/Chat';
import { ErrorMessage } from '../components/ErrorMessage';
import { FileList } from '../components/FileList';
import { Preview } from '../components/Preview';
import { DraftPreview, Failure, ProgressSteps } from '../components/Progress';
import { StatusTag } from '../components/StatusTag';
import { api } from '../lib/api';
import { confirmDelete } from '../lib/confirmDelete';
import { FORMATS, formatDate, isRunning } from '../lib/format';
import { usePolling } from '../lib/usePolling';

export function DocumentPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const load = useCallback(() => api.document(id), [id]);
  const { data: doc, error, refresh } = usePolling(load, isRunning);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
    } catch (cause) {
      setActionError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const retry = () => run(() => api.retry(id).then(refresh));
  const addFormats = async (formats: string[]) => {
    const labels = FORMATS.filter((format) => formats.includes(format.id)).map(({ label }) => label);
    await api.sendMessage(id, `Ajoute le document en ${labels.join(', ')}, avec le même contenu.`, {
      addedFormats: formats,
    });
    await refresh();
  };
  const remove = async () => {
    if (doc && (await confirmDelete(doc.title, () => api.remove(id)))) navigate('/documents');
  };

  if (!doc) {
    return (
      <div className="page">
        <BackLink />
        <ErrorMessage message={error?.message} />
      </div>
    );
  }

  const outputs = doc.files.filter((file) => file.kind === 'output');
  // Dès la première livraison, l'aperçu et la conversation remplacent le suivi.
  const delivered = outputs.length > 0;
  const inputs = [
    ...doc.files.filter((file) => file.kind === 'template'),
    ...doc.files.filter((file) => file.kind === 'source' && !file.messageId),
  ];

  // Le serveur refuse la suppression pendant que l'IA travaille.
  const deleteButton = doc.status !== 'processing' && (
    <Button variant="quiet" className="delete" onClick={remove}>
      <Trash2 size={17} aria-hidden="true" /> Supprimer
    </Button>
  );

  return (
    <div className={delivered ? 'page workspace-page' : 'page tracking'}>
      <div className="document-head">
        <h1>{doc.title}</h1>
        <StatusTag status={doc.status} />
        <span className="muted">Demandé le {formatDate(doc.createdAt)}</span>
        <BackLink />
      </div>
      <ErrorMessage message={actionError ?? error?.message} />

      {delivered ? (
        <div className="workspace">
          <Chat doc={doc} onSend={(content, files) => api.sendMessage(id, content, { files }).then(refresh)}>
            <FileList files={inputs} />
          </Chat>
          <Preview files={outputs} working={isRunning(doc)} onAddFormats={addFormats}>
            {deleteButton}
          </Preview>
        </div>
      ) : (
        <div className="tracking-columns">
          <section className="panel tracking-side">
            {isRunning(doc) && (
              <div className="tracking-status" aria-live="polite">
                <h2>{doc.status === 'pending' ? 'Votre demande est dans la file' : "L'IA rédige votre document"}</h2>
                <p className="muted">Cela prend souvent plusieurs minutes. Vous pouvez quitter cette page.</p>
                <ProgressSteps waiting={doc.status === 'pending'} />
              </div>
            )}
            <div>
              <h2>Votre demande</h2>
              <p className="prewrap">{doc.instructions}</p>
              <FileList files={inputs} />
            </div>
          </section>
          <AnimatePresence mode="wait">
            <motion.div
              key={isRunning(doc) ? 'running' : 'failed'}
              className="tracking-main"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
            >
              {isRunning(doc) ? (
                <DraftPreview doc={doc}>{deleteButton}</DraftPreview>
              ) : (
                <Failure message={doc.error}>
                  <Button onClick={retry} disabled={busy}>
                    <RotateCcw size={17} aria-hidden="true" /> Relancer
                  </Button>
                  {deleteButton}
                </Failure>
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/documents" className="back">
      <ArrowLeft size={17} aria-hidden="true" /> Mes documents
    </Link>
  );
}
