import { type ContactMessage, request, type Status } from './api';

export interface Admin {
  id: string;
  name: string;
  email: string;
  /** Nombre de comptes administrateurs. */
  admins: number;
  /** Messages de contact non lus. */
  unread: number;
}

export interface AdminMessage extends ContactMessage {
  id: string;
  isRead: boolean;
  createdAt: string;
}

export interface Stats {
  users: { total: number; blocked: number; recent: number };
  documents: {
    total: number;
    recent: number;
    pending: number;
    processing: number;
    completed: number;
    failed: number;
  };
  files: { total: number; bytes: number };
  requests: { lastDay: number };
  ai: { provider: 'openrouter' | 'claude'; ready: boolean };
  formats: { format: string; count: number }[];
  days: { day: string; documents: number; signups: number }[];
  active: { id: string; name: string; documents: number }[];
  failures: { id: string; userId: string; name: string; error: string | null; createdAt: string }[];
}

export interface Account {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isAdmin: boolean;
  blocked: boolean;
  dailyLimit: number | null;
  createdAt: string;
  lastLoginAt: string | null;
  documents: number;
}

/** Une demande vue par l'administrateur : jamais son titre ni son contenu. */
export interface RequestSummary {
  id: string;
  formats: string[];
  status: Status;
  createdAt: string;
}

export interface AccountDetails extends Account {
  storage: number;
  latest: RequestSummary[];
}

export type AdminRequest = RequestSummary & { user: { id: string; name: string } };

export interface Page<T> {
  total: number;
  pages: number;
  items: T[];
}

export interface PageQuery {
  search: string;
  filter: string;
  page: number;
}

export interface SiteSettings {
  signupsOpen: boolean;
  documentsOpen: boolean;
  dailyLimit: number;
  contactEmail: string | null;
  contactPhone: string | null;
  contactPhone2: string | null;
}

const queryOf = ({ search, filter, page }: PageQuery) =>
  new URLSearchParams({ search, filter, page: String(page) });

export const adminApi = {
  me: () => request<Admin>('GET', '/admin/me'),
  login: (body: { identifier: string; password: string }) =>
    request<Admin>('POST', '/admin/login', body),
  logout: () => request<void>('POST', '/admin/logout'),
  stats: (days: number) => request<Stats>('GET', `/admin/stats?days=${days}`),
  users: (query: PageQuery) => request<Page<Account>>('GET', `/admin/users?${queryOf(query)}`),
  user: (id: string) => request<AccountDetails>('GET', `/admin/users/${id}`),
  updateUser: (id: string, body: { blocked?: boolean; dailyLimit?: number | null }) =>
    request<AccountDetails>('PATCH', `/admin/users/${id}`, body),
  resetPassword: (id: string) =>
    request<{ password: string }>('POST', `/admin/users/${id}/password`),
  removeUser: (id: string) => request<void>('DELETE', `/admin/users/${id}`),
  documents: (query: PageQuery) =>
    request<Page<AdminRequest>>('GET', `/admin/documents?${queryOf(query)}`),
  retry: (id: string) => request<void>('POST', `/admin/documents/${id}/retry`),
  cancel: (id: string) => request<void>('POST', `/admin/documents/${id}/cancel`),
  removeDocument: (id: string) => request<void>('DELETE', `/admin/documents/${id}`),
  messages: (query: PageQuery) =>
    request<Page<AdminMessage>>('GET', `/admin/messages?${queryOf(query)}`),
  readMessage: (id: string, isRead: boolean) =>
    request<void>('PATCH', `/admin/messages/${id}`, { isRead }),
  removeMessage: (id: string) => request<void>('DELETE', `/admin/messages/${id}`),
  settings: () => request<SiteSettings>('GET', '/admin/settings'),
  updateSettings: (body: SiteSettings) => request<SiteSettings>('PUT', '/admin/settings', body),
};
