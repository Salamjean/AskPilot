import { Link } from 'react-router-dom';
import { type Account, adminApi } from '../../lib/adminApi';
import { formatDay } from '../../lib/format';
import { AdminList } from './AdminList';

const FILTERS = [
  { value: 'all', label: 'Tous' },
  { value: 'active', label: 'Actifs' },
  { value: 'blocked', label: 'Suspendus' },
  { value: 'admin', label: 'Administrateurs' },
];

export function AccountsPage() {
  return (
    <AdminList
      title="Utilisateurs"
      searchLabel="Nom, e-mail ou téléphone"
      filters={FILTERS}
      columns={['Utilisateur', 'Téléphone', 'Inscription', 'Dernière connexion', 'Documents', 'État']}
      empty="Aucun compte ne correspond."
      load={adminApi.users}
    >
      {(user) => (
        <tr key={user.id}>
          <td>
            <Link to={`/admin/utilisateurs/${user.id}`}>{user.name}</Link>
            <small>{user.email}</small>
          </td>
          <td data-label="Téléphone">{user.phone ?? '–'}</td>
          <td data-label="Inscription">{formatDay(user.createdAt)}</td>
          <td data-label="Dernière connexion">{user.lastLoginAt ? formatDay(user.lastLoginAt) : '–'}</td>
          <td data-label="Documents">{user.documents}</td>
          <td data-label="État">
            <AccountTag user={user} />
          </td>
        </tr>
      )}
    </AdminList>
  );
}

export function AccountTag({ user }: { user: Account }) {
  if (user.blocked) return <span className="status status-failed">Suspendu</span>;
  if (user.isAdmin) return <span className="status status-processing">Administrateur</span>;
  return <span className="status status-completed">Actif</span>;
}
