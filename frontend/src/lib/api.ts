export interface User {
  id: string;
  name: string;
  lastName: string;
  firstName: string | null;
  phone: string | null;
  email: string;
}

export interface Profile {
  lastName: string;
  firstName: string;
  phone: string;
  email: string;
}

export interface Registration extends Profile {
  password: string;
}

export interface Contact {
  email: string | null;
  phone: string | null;
  phone2: string | null;
}

export interface ContactMessage {
  name: string;
  /** Adresse e-mail ou téléphone. */
  replyTo: string;
  content: string;
}

export type Status = 'pending' | 'processing' | 'completed' | 'failed';

export interface DocFile {
  id: string;
  /** Message auquel le fichier est joint ; vide pour la demande de départ. */
  messageId: string | null;
  kind: 'template' | 'source' | 'output';
  name: string;
  size: number;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant' | 'error';
  content: string;
}

export interface Doc {
  id: string;
  title: string;
  instructions: string;
  formats: string[];
  status: Status;
  summary: string | null;
  error: string | null;
  createdAt: string;
  files: DocFile[];
  /** Absent de la liste des documents. */
  messages?: Message[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

let onSessionExpired = () => {};
export const setSessionExpiredHandler = (handler: () => void) => {
  onSessionExpired = handler;
};

export async function request<T>(method: string, path: string, body?: object): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: body && !(body instanceof FormData) ? { 'Content-Type': 'application/json' } : {},
      body: body instanceof FormData ? body : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Connexion au serveur impossible. Vérifiez votre réseau.', 0);
  }
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (response.ok) return data;

  if (response.status === 401 && !path.startsWith('/admin')) onSessionExpired();
  throw new ApiError(errorMessage(response.status, data?.message), response.status);
}

function errorMessage(status: number, message: string | string[] | undefined): string {
  if (status === 413) return 'Un des fichiers dépasse 25 Mo.';
  if (status === 429 && !String(message).startsWith('Limite')) {
    return 'Trop de tentatives. Patientez une minute.';
  }
  if (status >= 500 || !message) return 'Le serveur ne répond pas correctement. Réessayez.';
  return Array.isArray(message) ? message[0] : message;
}

export const api = {
  contact: () => request<Contact>('GET', '/contact'),
  sendContact: (body: ContactMessage) => request<void>('POST', '/contact', body),
  me: () => request<User>('GET', '/auth/me'),
  login: (body: { identifier: string; password: string }) =>
    request<User>('POST', '/auth/login', body),
  register: (body: Registration) => request<User>('POST', '/auth/register', body),
  updateProfile: (body: Profile) => request<User>('PATCH', '/auth/me', body),
  changePassword: (body: { currentPassword: string; newPassword: string }) =>
    request<User>('POST', '/auth/me/password', body),
  logout: () => request<void>('POST', '/auth/logout'),
  documents: () => request<Doc[]>('GET', '/documents'),
  document: (id: string) => request<Doc>('GET', `/documents/${id}`),
  createDocument: (form: FormData) => request<Doc>('POST', '/documents', form),
  retry: (id: string) => request<Doc>('POST', `/documents/${id}/retry`),
  remove: (id: string) => request<void>('DELETE', `/documents/${id}`),
  sendMessage: (
    id: string,
    content: string,
    { files = [], addedFormats }: { files?: File[]; addedFormats?: string[] } = {},
  ) => {
    let body: object = { content, addedFormats };
    if (files.length > 0) {
      const form = new FormData();
      form.set('content', content);
      files.forEach((file) => form.append('sources', file));
      body = form;
    }
    return request<Doc>('POST', `/documents/${id}/messages`, body);
  },
  fileUrl: (id: string) => `/api/files/${id}`,
  fileContent: async (id: string) => {
    const response = await fetch(`/api/files/${id}`);
    if (!response.ok) throw new ApiError('Fichier indisponible.', response.status);
    return response.blob();
  },
};
