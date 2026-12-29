import type { Doc, Status } from './api';

export const FORMATS = [
  { id: 'docx', label: 'Word', color: '#1f5fbf' },
  { id: 'xlsx', label: 'Excel', color: '#17784a' },
  { id: 'pptx', label: 'PowerPoint', color: '#c2471d' },
  { id: 'pdf', label: 'PDF', color: '#c1272d' },
  { id: 'csv', label: 'CSV', color: '#3f6f73' },
  { id: 'txt', label: 'Texte', color: '#555f6d' },
  { id: 'md', label: 'Markdown', color: '#5b4b9a' },
  { id: 'html', label: 'Page web', color: '#a3541a' },
];

export const STATUS_LABELS: Record<Status, string> = {
  pending: 'En attente',
  processing: 'En rédaction',
  completed: 'Prêt',
  failed: 'Échec',
};

export const isRunning = (doc: Pick<Doc, 'status'>) => doc.status === 'pending' || doc.status === 'processing';

export const extensionOf = (name: string) =>
  name.includes('.') ? name.split('.').pop()!.toLowerCase() : '';

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} o`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} Ko`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1).replace('.', ',')} Mo`;
  return `${(bytes / 1024 ** 3).toFixed(1).replace('.', ',')} Go`;
}

/** « 1 document », « 1 204 documents ». */
export const plural = (count: number, word: string) =>
  `${count.toLocaleString('fr-FR')} ${word}${count > 1 ? 's' : ''}`;

const dateFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
export const formatDate = (iso: string) => dateFormat.format(new Date(iso));

const dayFormat = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium' });
export const formatDay = (iso: string) => dayFormat.format(new Date(iso));
