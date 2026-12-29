import { Ban, RotateCcw, Trash2 } from 'lucide-react';
import { type ReactNode, useState } from 'react';
import { Link } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Sheet } from '../../components/Sheet';
import { StatusTag } from '../../components/StatusTag';
import { type AdminRequest, adminApi, type Page, type RequestSummary } from '../../lib/adminApi';
import { confirmAction } from '../../lib/confirmDelete';
import { formatDate, isRunning } from '../../lib/format';
import { AdminList } from './AdminList';

const FILTERS = [
  { value: 'all', label: 'Tous' },
  { value: 'running', label: 'En cours' },
  { value: 'completed', label: 'Prêts' },
  { value: 'failed', label: 'Échecs' },
];
const anyRunning = ({ items }: Page<AdminRequest>) => items.some(isRunning);

/** Suivi des demandes. Leur titre et leur contenu restent privés : le serveur ne les envoie pas. */
export function AdminDocumentsPage() {
  const [error, setError] = useState<string | null>(null);
  return (
    <AdminList
      title="Documents"
      searchLabel="Nom ou e-mail"
      filters={FILTERS}
      columns={['Utilisateur', 'Types', 'Demandé le', 'État', 'Actions']}
      empty="Aucun document ne correspond."
      load={adminApi.documents}
      isActive={anyRunning}
      notice={<ErrorMessage message={error} />}
    >
      {(doc, refresh) => (
        <RequestRow key={doc.id} doc={doc} onChange={refresh} onError={setError}>
          <td>
            <Link to={`/admin/utilisateurs/${doc.user.id}`}>{doc.user.name}</Link>
          </td>
        </RequestRow>
      )}
    </AdminList>
  );
}

interface RowProps {
  doc: RequestSummary;
  onChange: () => Promise<void>;
  onError: (message: string | null) => void;
  /** Première cellule, avec l'utilisateur. */
  children?: ReactNode;
}

export function RequestRow({ doc, onChange, onError, children }: RowProps) {
  const [busy, setBusy] = useState(false);

  const retry = async () => {
    setBusy(true);
    onError(null);
    try {
      await adminApi.retry(doc.id);
      await onChange();
    } catch (cause) {
      onError((cause as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const cancel = async () => {
    const done = await confirmAction({
      title: 'Annuler cette demande ?',
      text: "L'IA ne la traitera pas. L'utilisateur verra qu'elle a été annulée.",
      confirmLabel: 'Oui, annuler la demande',
      action: () => adminApi.cancel(doc.id),
    });
    if (done) await onChange();
  };
  const remove = async () => {
    const done = await confirmAction({
      title: 'Supprimer ce document ?',
      text: "L'utilisateur perdra définitivement ce document et tous ses fichiers.",
      confirmLabel: 'Oui, supprimer',
      action: () => adminApi.removeDocument(doc.id),
    });
    if (done) await onChange();
  };

  return (
    <tr>
      {children}
      <td data-label="Types">
        <span className="admin-sheets">
          {doc.formats.map((format) => (
            <Sheet key={format} name={format} />
          ))}
          <span className="visually-hidden">{doc.formats.join(', ')}</span>
        </span>
      </td>
      <td data-label="Demandé le">{formatDate(doc.createdAt)}</td>
      <td data-label="État">
        <StatusTag status={doc.status} />
      </td>
      <td>
        <div className="admin-actions message-actions">
          {doc.status === 'failed' && (
            <Button variant="quiet" onClick={retry} disabled={busy}>
              <RotateCcw size={17} aria-hidden="true" /> Relancer
            </Button>
          )}
          {doc.status === 'pending' && (
            <Button variant="quiet" onClick={cancel}>
              <Ban size={17} aria-hidden="true" /> Annuler
            </Button>
          )}
          {doc.status !== 'processing' && (
            <Button variant="quiet" className="delete" onClick={remove}>
              <Trash2 size={17} aria-hidden="true" /> Supprimer
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}
