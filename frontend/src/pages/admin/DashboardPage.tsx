import { motion } from 'motion/react';
import { type ReactNode, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Filters } from '../../components/Filters';
import { Sheet } from '../../components/Sheet';
import { adminApi, type Stats } from '../../lib/adminApi';
import { FORMATS, formatDate, formatSize, plural } from '../../lib/format';
import { useAdminData } from '../../lib/useAdminData';
import { DayChart } from './DayChart';

const PERIODS = [7, 30, 90].map((days) => ({ value: days, label: `${days} jours` }));
const number = (value: number) => value.toLocaleString('fr-FR');
const anyRunning = ({ documents }: Stats) => documents.pending + documents.processing > 0;

export function DashboardPage() {
  const [days, setDays] = useState(30);
  const load = useCallback(() => adminApi.stats(days), [days]);
  const { data, error } = useAdminData(load, anyRunning);

  return (
    <div className="page admin">
      <div className="admin-head">
        <h1>Tableau de bord</h1>
        <Filters label="Période" options={PERIODS} value={days} onChange={setDays} />
      </div>
      <ErrorMessage message={error?.message} />
      {data && <Dashboard stats={data} />}
    </div>
  );
}

function Dashboard({ stats }: { stats: Stats }) {
  const { users, documents, files, requests, ai } = stats;
  const period = `sur ${stats.days.length} jours`;
  const finished = documents.completed + documents.failed;
  const formats = stats.formats.filter(({ count }) => count > 0).sort((a, b) => b.count - a.count);
  const most = formats[0]?.count ?? 1;

  return (
    <>
      {!ai.ready && (
        <ErrorMessage message="La clé de l'IA manque dans le fichier .env : aucun document ne peut être rédigé." />
      )}
      <ul className="tiles">
        <Tile to="/admin/utilisateurs" label="Utilisateurs" value={number(users.total)}>
          +{number(users.recent)} {period}
          {users.blocked > 0 && `, ${plural(users.blocked, 'suspendu')}`}
        </Tile>
        <Tile to="/admin/documents" label="Documents" value={number(documents.total)}>
          +{number(documents.recent)} {period}
        </Tile>
        <Tile
          to="/admin/documents?filtre=running"
          label="En cours"
          value={number(documents.pending + documents.processing)}
        >
          {number(documents.processing)} en rédaction, {number(documents.pending)} en attente
        </Tile>
        <Tile
          to="/admin/documents?filtre=failed"
          label="Réussite"
          value={finished ? `${Math.round((documents.completed / finished) * 100)} %` : '–'}
        >
          {plural(documents.failed, 'échec')}
        </Tile>
        <Tile label="Demandes à l'IA" value={number(requests.lastDay)}>
          sur 24 h, avec {ai.provider === 'claude' ? 'Claude' : 'OpenRouter'}
        </Tile>
        <Tile label="Fichiers" value={formatSize(files.bytes)}>
          {plural(files.total, 'fichier')}
        </Tile>
      </ul>

      <div className="admin-columns">
        <DayChart title="Documents demandés" unit={['document', 'documents']} days={stats.days} value="documents" />
        <DayChart title="Inscriptions" unit={['inscription', 'inscriptions']} days={stats.days} value="signups" />
      </div>

      <div className="admin-columns admin-thirds">
        <section className="panel">
          <h2>Types demandés</h2>
          {formats.length === 0 && <p className="muted">Aucune demande {period}.</p>}
          <ul className="rank">
            {formats.map(({ format, count }) => (
              <li key={format}>
                <Sheet name={format} />
                <span>{FORMATS.find(({ id }) => id === format)?.label ?? format}</span>
                <span className="rank-track" aria-hidden="true">
                  <motion.span
                    initial={{ width: 0 }}
                    animate={{ width: `${(count / most) * 100}%` }}
                    transition={{ duration: 0.45, ease: 'easeOut' }}
                  />
                </span>
                <strong>{number(count)}</strong>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>Comptes les plus actifs</h2>
          {stats.active.length === 0 && <p className="muted">Aucune demande {period}.</p>}
          <ul className="admin-links">
            {stats.active.map((user) => (
              <li key={user.id}>
                <Link to={`/admin/utilisateurs/${user.id}`}>{user.name}</Link>
                <small>{plural(user.documents, 'document')}</small>
              </li>
            ))}
          </ul>
        </section>
        <section className="panel">
          <h2>Derniers échecs</h2>
          {stats.failures.length === 0 && <p className="muted">Aucun document en échec.</p>}
          <ul className="admin-links">
            {stats.failures.map((doc) => (
              <li key={doc.id}>
                <Link to={`/admin/utilisateurs/${doc.userId}`}>{doc.name}</Link>
                <small>
                  {formatDate(doc.createdAt)}
                  {doc.error && ` : ${doc.error}`}
                </small>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}

function Tile({ to, label, value, children }: { to?: string; label: string; value: string; children: ReactNode }) {
  const content = (
    <>
      <span>{label}</span>
      <strong>{value}</strong>
      <small>{children}</small>
    </>
  );
  return (
    <motion.li whileTap={to ? { scale: 0.97 } : undefined}>
      {to ? (
        <Link to={to} className="tile">
          {content}
        </Link>
      ) : (
        <div className="tile">{content}</div>
      )}
    </motion.li>
  );
}
