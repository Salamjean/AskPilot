import { useCallback, useEffect, useState } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { type Admin, adminApi } from '../../lib/adminApi';
import { AdminSessionExpired } from '../../lib/useAdminData';
import { AccountPage } from './AccountPage';
import { AccountsPage } from './AccountsPage';
import { AdminDocumentsPage } from './AdminDocumentsPage';
import { AdminLayout } from './AdminLayout';
import { AdminLoginPage } from './AdminLoginPage';
import { DashboardPage } from './DashboardPage';
import { MessagesPage } from './MessagesPage';
import { SettingsPage } from './SettingsPage';
import '../../admin.css';

export default function AdminApp() {
  // undefined : vérification de la session en cours.
  const [admin, setAdmin] = useState<Admin | null | undefined>(undefined);
  const close = useCallback(() => setAdmin(null), []);

  useEffect(() => {
    document.title = 'AskPilot, administration';
    adminApi.me().then(setAdmin, close);
    return () => {
      document.title = 'AskPilot';
    };
  }, [close]);

  // Une erreur réseau garde les derniers chiffres affichés.
  const refresh = useCallback(() => adminApi.me().then(setAdmin, () => {}), []);

  if (admin === undefined) return null;
  if (!admin) {
    return (
      <Routes>
        <Route path="/admin/link" element={<AdminLoginPage onLogin={setAdmin} />} />
        <Route path="*" element={<Navigate to="/admin/link" replace />} />
      </Routes>
    );
  }
  return (
    <AdminSessionExpired value={close}>
      <Routes>
        <Route element={<AdminLayout admin={admin} onRefresh={refresh} onLogout={close} />}>
          <Route path="/admin" element={<DashboardPage />} />
          <Route path="/admin/utilisateurs" element={<AccountsPage />} />
          <Route path="/admin/utilisateurs/:id" element={<AccountPage admin={admin} />} />
          <Route path="/admin/documents" element={<AdminDocumentsPage />} />
          <Route path="/admin/messages" element={<MessagesPage />} />
          <Route path="/admin/reglages" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/admin" replace />} />
        </Route>
      </Routes>
    </AdminSessionExpired>
  );
}
