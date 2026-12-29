import { createHash } from 'node:crypto';

/** Inscrite dans la session : changer le mot de passe ferme donc toutes les sessions du compte. */
export const passwordMark = (passwordHash: string): string =>
  createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);

export interface SessionToken {
  sub: string;
  mark: string;
  /** Session ouverte depuis la page de l'administrateur. */
  admin?: true;
}
