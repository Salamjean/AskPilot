import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { Layout } from './components/Layout';
import { useAuth } from './lib/auth';
import { AuthPage } from './pages/AuthPage';
import { DocumentPage } from './pages/DocumentPage';
import { DocumentsPage } from './pages/DocumentsPage';
import { NewDocumentPage } from './pages/NewDocumentPage';
import { ProfilePage } from './pages/ProfilePage';

// Chargée à part : les utilisateurs ne téléchargent pas l'administration.
const AdminApp = lazy(() => import('./pages/admin/AdminApp'));

export function App() {
  const { user, loading } = useAuth();
  const { pathname } = useLocation();

  if (/^\/admin(\/|$)/.test(pathname)) {
    return (
      <Suspense>
        <AdminApp />
      </Suspense>
    );
  }
  if (loading) return null;

  if (!user) {
    return (
      <Routes>
        <Route path="/connexion" element={<AuthPage mode="login" />} />
        <Route path="/inscription" element={<AuthPage mode="register" />} />
        <Route path="*" element={<Navigate to="/connexion" replace />} />
      </Routes>
    );
  }
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<NewDocumentPage />} />
        <Route path="/documents" element={<DocumentsPage />} />
        <Route path="/documents/:id" element={<DocumentPage />} />
        <Route path="/profil" element={<ProfilePage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
