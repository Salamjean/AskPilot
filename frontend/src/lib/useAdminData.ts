import { createContext, useContext, useEffect } from 'react';
import { usePolling } from './usePolling';

/** Ramène à la page de connexion quand la session de l'administrateur est terminée. */
export const AdminSessionExpired = createContext<() => void>(() => {});

/** Comme usePolling, avec la fin de session de l'administration. */
export function useAdminData<T>(load: () => Promise<T>, isActive: (data: T) => boolean = never) {
  const result = usePolling(load, isActive);
  const expired = useContext(AdminSessionExpired);
  const status = result.error?.status;
  useEffect(() => {
    if (status === 401) expired();
  }, [status, expired]);
  return result;
}

const never = () => false;
