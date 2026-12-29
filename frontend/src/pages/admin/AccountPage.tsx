import { ArrowLeft, Copy, KeyRound, LockKeyhole, LockKeyholeOpen, Trash2 } from 'lucide-react';
import { type FormEvent, useCallback, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { type Admin, adminApi } from '../../lib/adminApi';
import { confirmAction } from '../../lib/confirmDelete';
import { formatDate, formatSize, plural } from '../../lib/format';
import { useAdminData } from '../../lib/useAdminData';
import { AccountTag } from './AccountsPage';
import { RequestRow } from './AdminDocumentsPage';
import { AdminTable } from './AdminList';

export function AccountPage({ admin }: { admin: Admin }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const load = useCallback(() => adminApi.user(id), [id]);
  const { data: user, error, refresh } = useAdminData(load);
  const [requestError, setRequestError] = useState<string | null>(null);
  const [limitError, setLimitError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [password, setPassword] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  if (!user) {
    return (
      <div className="page admin">
        <BackLink />
        <ErrorMessage message={error?.message} />
      </div>
    );
  }
  const isSelf = user.id === admin.id;

  const toggleBlocked = async () => {
    const done = await confirmAction(
      user.blocked
        ? {
            title: 'Réactiver ce compte ?',
            text: `${user.name} pourra de nouveau se connecter.`,
            confirmLabel: 'Oui, réactiver',
            danger: false,
            action: () => adminApi.updateUser(id, { blocked: false }),
          }
        : {
            title: 'Suspendre ce compte ?',
            text: `Les sessions de ${user.name} seront fermées et la connexion refusée. Ses documents sont conservés.`,
            confirmLabel: 'Oui, suspendre',
            action: () => adminApi.updateUser(id, { blocked: true }),
          },
    );
    if (done) await refresh();
  };
  const resetPassword = async () => {
    await confirmAction({
      title: 'Créer un nouveau mot de passe ?',
      text: `L'ancien mot de passe de ${user.name} ne marchera plus et ses sessions seront fermées.`,
      confirmLabel: 'Oui, le changer',
      action: async () => {
        setPassword((await adminApi.resetPassword(id)).password);
        setCopied(false);
      },
    });
  };
  const remove = async () => {
    const done = await confirmAction({
      title: 'Supprimer ce compte ?',
      text: `Le compte de ${user.name} sera supprimé définitivement, avec tout son contenu (${plural(user.documents, 'document')}).`,
      confirmLabel: 'Oui, supprimer',
      action: () => adminApi.removeUser(id),
    });
    if (done) navigate('/admin/utilisateurs');
  };
  const saveLimit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const value = String(new FormData(event.currentTarget).get('limit')).trim();
    setLimitError(null);
    setSaved(false);
    try {
      await adminApi.updateUser(id, { dailyLimit: value === '' ? null : Number(value) });
      await refresh();
      setSaved(true);
    } catch (cause) {
      setLimitError((cause as Error).message);
    }
  };

  return (
    <div className="page admin">
      <BackLink />
      <div className="admin-head">
        <div className="document-head">
          <h1>{user.name}</h1>
          <AccountTag user={user} />
        </div>
        <div className="admin-actions">
          {!isSelf && (
            <Button variant="quiet" onClick={toggleBlocked}>
              {user.blocked ? (
                <LockKeyholeOpen size={17} aria-hidden="true" />
              ) : (
                <LockKeyhole size={17} aria-hidden="true" />
              )}
              {user.blocked ? 'Réactiver' : 'Suspendre'}
            </Button>
          )}
          {!user.isAdmin && (
            <>
              <Button variant="quiet" onClick={resetPassword}>
                <KeyRound size={17} aria-hidden="true" /> Nouveau mot de passe
              </Button>
              <Button variant="quiet" className="delete" onClick={remove}>
                <Trash2 size={17} aria-hidden="true" /> Supprimer
              </Button>
            </>
          )}
        </div>
      </div>
      <ErrorMessage message={error?.message} />

      {password && (
        <div className="admin-password" role="status">
          <p>
            Nouveau mot de passe : <code>{password}</code>
            <small>Transmettez-le maintenant, il ne sera plus affiché.</small>
          </p>
          <Button
            variant="quiet"
            onClick={() => navigator.clipboard?.writeText(password).then(() => setCopied(true))}
          >
            <Copy size={17} aria-hidden="true" /> {copied ? 'Copié' : 'Copier'}
          </Button>
        </div>
      )}

      <div className="admin-columns">
        <section className="panel">
          <h2>Informations</h2>
          <dl className="admin-facts">
            <dt>E-mail</dt>
            <dd>{user.email}</dd>
            <dt>Téléphone</dt>
            <dd>{user.phone ?? '–'}</dd>
            <dt>Inscription</dt>
            <dd>{formatDate(user.createdAt)}</dd>
            <dt>Dernière connexion</dt>
            <dd>{user.lastLoginAt ? formatDate(user.lastLoginAt) : '–'}</dd>
            <dt>Documents</dt>
            <dd>{user.documents}</dd>
            <dt>Espace utilisé</dt>
            <dd>{formatSize(user.storage)}</dd>
          </dl>
        </section>
        <form className="panel" onSubmit={saveLimit} onChange={() => setSaved(false)}>
          <h2>Limite de demandes</h2>
          <label>
            Demandes par 24 h
            <input
              name="limit"
              type="number"
              min={0}
              max={10000}
              step={1}
              defaultValue={user.dailyLimit ?? ''}
              placeholder="Limite du site"
              aria-describedby="limit-hint"
            />
            <small id="limit-hint">Laissez vide pour suivre la limite du site.</small>
          </label>
          <ErrorMessage message={limitError} />
          <Button type="submit">{saved ? 'Enregistré' : 'Enregistrer'}</Button>
        </form>
      </div>

      <h2>Dernières demandes</h2>
      <ErrorMessage message={requestError} />
      {user.latest.length === 0 ? (
        <p className="muted">Ce compte n'a pas encore de document.</p>
      ) : (
        <AdminTable columns={['Types', 'Demandé le', 'État', 'Actions']}>
          {user.latest.map((doc) => (
            <RequestRow key={doc.id} doc={doc} onChange={refresh} onError={setRequestError} />
          ))}
        </AdminTable>
      )}
    </div>
  );
}

function BackLink() {
  return (
    <Link to="/admin/utilisateurs" className="back">
      <ArrowLeft size={17} aria-hidden="true" /> Utilisateurs
    </Link>
  );
}
