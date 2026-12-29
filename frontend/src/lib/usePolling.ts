import { useCallback, useEffect, useState } from 'react';
import { ApiError } from './api';

/** Charge une donnée, puis la recharge toutes les 2,5 s tant que `isActive` est vrai. */
export function usePolling<T>(load: () => Promise<T>, isActive: (data: T) => boolean) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<ApiError | null>(null);

  const refresh = useCallback(async () => {
    try {
      setData(await load());
      setError(null);
    } catch (cause) {
      setError(cause as ApiError);
    }
  }, [load]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const active = data !== null && isActive(data);
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(refresh, 2500);
    return () => clearInterval(timer);
  }, [active, refresh]);

  return { data, error, refresh };
}
