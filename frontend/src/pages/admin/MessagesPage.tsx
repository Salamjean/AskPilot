import { MailCheck, MailOpen, Reply, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { type AdminMessage, adminApi } from '../../lib/adminApi';
import { confirmAction } from '../../lib/confirmDelete';
import { formatDate } from '../../lib/format';
import { AdminList } from './AdminList';

const FILTERS = [
  { value: 'all', label: 'Tous' },
  { value: 'unread', label: 'Non lus' },
];

const replyUrl = (to: string) =>
  to.includes('@') ? `mailto:${encodeURIComponent(to).replace('%40', '@')}` : `tel:${to.replace(/[^\d+]/g, '')}`;

export function MessagesPage() {
  const refreshBadge = useOutletContext<() => Promise<void>>();
  const [error, setError] = useState<string | null>(null);

  const toggleRead = async (message: AdminMessage, refresh: () => Promise<void>) => {
    setError(null);
    try {
      await adminApi.readMessage(message.id, !message.isRead);
      await Promise.all([refresh(), refreshBadge()]);
    } catch (cause) {
      setError((cause as Error).message);
    }
  };
  const remove = async (message: AdminMessage, refresh: () => Promise<void>) => {
    const done = await confirmAction({
      title: 'Supprimer ce message ?',
      text: `Le message de ${message.name} sera supprimé définitivement.`,
      confirmLabel: 'Oui, supprimer',
      action: () => adminApi.removeMessage(message.id),
    });
    if (done) await Promise.all([refresh(), refreshBadge()]);
  };

  return (
    <AdminList
      title="Messages"
      searchLabel="Nom, contact ou texte"
      filters={FILTERS}
      columns={['De', 'Message', 'Reçu le', 'Actions']}
      empty="Aucun message."
      load={adminApi.messages}
      notice={<ErrorMessage message={error} />}
    >
      {(message, refresh) => (
        <tr key={message.id} className={message.isRead ? undefined : 'unread'}>
          <td>
            <strong>{message.name}</strong>
            <small>{message.replyTo}</small>
          </td>
          <td className="message-text">
            {!message.isRead && <span className="visually-hidden">Non lu. </span>}
            {message.content}
          </td>
          <td data-label="Reçu le">{formatDate(message.createdAt)}</td>
          <td>
            <div className="admin-actions message-actions">
              <a className="button button-quiet" href={replyUrl(message.replyTo)}>
                <span className="button-content">
                  <Reply size={17} aria-hidden="true" /> Répondre
                </span>
              </a>
              <Button variant="quiet" onClick={() => toggleRead(message, refresh)}>
                {message.isRead ? (
                  <MailOpen size={17} aria-hidden="true" />
                ) : (
                  <MailCheck size={17} aria-hidden="true" />
                )}
                {message.isRead ? 'Non lu' : 'Lu'}
              </Button>
              <Button
                variant="quiet"
                className="delete"
                aria-label={`Supprimer le message de ${message.name}`}
                onClick={() => remove(message, refresh)}
              >
                <Trash2 size={17} aria-hidden="true" />
              </Button>
            </div>
          </td>
        </tr>
      )}
    </AdminList>
  );
}
