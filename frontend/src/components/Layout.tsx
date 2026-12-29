import { FilePlus2, FolderOpen } from 'lucide-react';
import { motion } from 'motion/react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { AccountMenu } from './AccountMenu';
import { Logo } from './Logo';

const LINKS = [
  { to: '/', label: 'Nouveau', Icon: FilePlus2 },
  { to: '/documents', label: 'Mes documents', Icon: FolderOpen },
];

export function Layout() {
  const { user, setUser } = useAuth();
  const { pathname } = useLocation();

  const logout = async () => {
    try {
      await api.logout();
      setUser(null);
    } catch {
      // Hors ligne : la session reste ouverte, l'utilisateur peut réessayer.
    }
  };

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <Link to="/" className="topbar-logo" aria-label="AskPilot, accueil">
            <Logo onDark />
          </Link>
          <nav className="tabs" aria-label="Navigation principale">
            {LINKS.map(({ to, label, Icon }) => (
              <NavLink key={to} to={to} end={to === '/'}>
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <motion.span
                        layoutId="nav-marker"
                        className="nav-marker"
                        transition={{ type: 'spring', stiffness: 450, damping: 34 }}
                      />
                    )}
                    <motion.span className="tab-content" whileTap={{ scale: 0.92 }}>
                      <Icon size={19} aria-hidden="true" />
                      {label}
                    </motion.span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          {user && <AccountMenu user={user} onLogout={logout} />}
        </div>
      </header>
      <motion.main
        key={pathname}
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22 }}
      >
        <Outlet />
      </motion.main>
    </>
  );
}
