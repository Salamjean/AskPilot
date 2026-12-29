import { FolderOpen, LayoutDashboard, LogOut, MessageSquareText, SlidersHorizontal, UsersRound } from 'lucide-react';
import { motion } from 'motion/react';
import { useEffect } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { Logo } from '../../components/Logo';
import { type Admin, adminApi } from '../../lib/adminApi';
import { plural } from '../../lib/format';

const LINKS = [
  { to: '/admin', label: 'Tableau de bord', short: 'Accueil', Icon: LayoutDashboard },
  { to: '/admin/utilisateurs', label: 'Utilisateurs', short: 'Comptes', Icon: UsersRound },
  { to: '/admin/documents', label: 'Documents', short: 'Documents', Icon: FolderOpen },
  { to: '/admin/messages', label: 'Messages', short: 'Messages', Icon: MessageSquareText },
  { to: '/admin/reglages', label: 'Réglages', short: 'Réglages', Icon: SlidersHorizontal },
];

interface Props {
  admin: Admin;
  onRefresh: () => Promise<void>;
  onLogout: () => void;
}

export function AdminLayout({ admin, onRefresh, onLogout }: Props) {
  const { pathname } = useLocation();

  // Les pastilles (administrateurs, messages non lus) se mettent à jour à chaque page ouverte.
  useEffect(() => {
    void onRefresh();
  }, [pathname, onRefresh]);

  const logout = async () => {
    try {
      await adminApi.logout();
      onLogout();
    } catch {
      // Hors ligne : la session reste ouverte, on peut réessayer.
    }
  };

  return (
    <>
      <header className="topbar admin-topbar">
        <div className="topbar-inner">
          <Link to="/admin" className="topbar-logo" aria-label={`Administration AskPilot, tableau de bord, ${plural(admin.admins, 'administrateur')}`}>
            <Logo onDark />
            <span className="admin-tag">Admin</span>
            <span className="admin-count" title={plural(admin.admins, 'administrateur')}>
              {admin.admins}
            </span>
          </Link>
          <nav className="tabs" aria-label="Navigation de l'administration">
            {LINKS.map(({ to, label, short, Icon }) => (
              <NavLink key={to} to={to} end={to === '/admin'} aria-label={to === '/admin/messages' && admin.unread > 0 ? `${label}, ${admin.unread} non lus` : label}>
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="admin-marker"
                        className="nav-marker"
                        transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      />
                    )}
                    <motion.span className="tab-content" whileTap={{ scale: 0.92 }}>
                      <Icon size={19} aria-hidden="true" />
                      <span className="tab-long">{label}</span>
                      <span className="tab-short">{short}</span>
                      {to === '/admin/messages' && admin.unread > 0 && (
                        <span className="tab-count">{admin.unread}</span>
                      )}
                    </motion.span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <motion.button
            type="button"
            className="account-trigger admin-logout"
            title={admin.email}
            aria-label={`Se déconnecter (${admin.name})`}
            whileTap={{ scale: 0.94 }}
            onClick={logout}
          >
            <span className="account-name">{admin.name}</span>
            <LogOut size={19} aria-hidden="true" />
          </motion.button>
        </div>
      </header>
      <motion.main
        key={pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
      >
        <Outlet context={onRefresh} />
      </motion.main>
    </>
  );
}
