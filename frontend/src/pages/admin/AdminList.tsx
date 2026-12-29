import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Button } from '../../components/Button';
import { ErrorMessage } from '../../components/ErrorMessage';
import { Filters } from '../../components/Filters';
import type { Page, PageQuery } from '../../lib/adminApi';
import { useAdminData } from '../../lib/useAdminData';

interface Props<T> {
  title: string;
  searchLabel: string;
  filters: { value: string; label: string }[];
  columns: string[];
  empty: string;
  load: (query: PageQuery) => Promise<Page<T>>;
  isActive?: (page: Page<T>) => boolean;
  /** Placé au-dessus de la liste. */
  notice?: ReactNode;
  children: (item: T, refresh: () => Promise<void>) => ReactNode;
}

/** Liste paginée avec recherche et filtre, gardés dans l'adresse pour le retour en arrière. */
export function AdminList<T>({ title, searchLabel, filters, columns, empty, load, isActive, notice, children }: Props<T>) {
  const [params, setParams] = useSearchParams();
  const filter = params.get('filtre') ?? filters[0].value;
  const search = params.get('recherche') ?? '';
  const page = Number(params.get('page')) || 1;
  const [typed, setTyped] = useState(search);

  const go = useCallback(
    (changes: Record<string, string>) =>
      setParams(
        (current) => {
          const next = new URLSearchParams(current);
          // Un nouveau filtre ou une nouvelle recherche repart de la première page.
          next.delete('page');
          Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
          return next;
        },
        { replace: true },
      ),
    [setParams],
  );

  useEffect(() => {
    if (typed.trim() === search) return;
    const timer = setTimeout(() => go({ recherche: typed.trim() }), 300);
    return () => clearTimeout(timer);
  }, [typed, search, go]);

  const loadPage = useCallback(() => load({ search, filter, page }), [load, search, filter, page]);
  const { data, error, refresh } = useAdminData(loadPage, isActive);

  return (
    <div className="page admin">
      <div className="admin-head">
        <h1>
          {title} {data && <small>{data.total.toLocaleString('fr-FR')}</small>}
        </h1>
      </div>
      <div className="library-tools">
        <Filters label={`Filtrer : ${title}`} options={filters} value={filter} onChange={(filtre) => go({ filtre })} />
        <div className="search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            aria-label={searchLabel}
            placeholder={searchLabel}
            maxLength={190}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>
      <ErrorMessage message={error?.message} />
      {notice}
      {data?.items.length === 0 && (
        <p className="library-none muted" role="status">
          {empty}
        </p>
      )}
      {data && data.items.length > 0 && (
        <AdminTable columns={columns}>{data.items.map((item) => children(item, refresh))}</AdminTable>
      )}
      {data && data.pages > 1 && (
        <nav className="pager" aria-label="Pages">
          <Button variant="quiet" disabled={page <= 1} onClick={() => go({ page: String(page - 1) })}>
            <ChevronLeft size={18} aria-hidden="true" /> Précédent
          </Button>
          <span>
            Page {page} sur {data.pages}
          </span>
          <Button variant="quiet" disabled={page >= data.pages} onClick={() => go({ page: String(page + 1) })}>
            Suivant <ChevronRight size={18} aria-hidden="true" />
          </Button>
        </nav>
      )}
    </div>
  );
}

export function AdminTable({ columns, children }: { columns: string[]; children: ReactNode }) {
  return (
    <div className="admin-table">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column} scope="col">
                {column}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}
