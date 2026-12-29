import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { OUTPUT_FORMATS } from '../documents/formats.js';

type Row = Record<string, string | number | null>;
const toNumbers = (row: Row) =>
  Object.fromEntries(Object.entries(row).map(([key, value]) => [key, Number(value ?? 0)]));

/** Chiffres du tableau de bord. Les administrateurs ne comptent pas parmi les utilisateurs. Les jours sont ceux du serveur MySQL. */
@Injectable()
export class StatsService {
  constructor(
    @InjectDataSource() private readonly db: DataSource,
    private readonly config: ConfigService,
  ) {}

  async get(days: number) {
    const since = days - 1;
    const formatSums = OUTPUT_FORMATS.map(
      (format) => `SUM(JSON_CONTAINS(formats, '"${format}"')) AS ${format}`,
    ).join(', ');
    const perDay = (table: string, condition = 'true') =>
      this.db.query<{ day: string; count: string }[]>(
        `SELECT DATE_FORMAT(createdAt, '%Y-%m-%d') AS day, COUNT(*) AS count FROM ${table}
         WHERE ${condition} AND createdAt >= CURDATE() - INTERVAL ? DAY GROUP BY day`,
        [since],
      );

    const [[users], [documents], [files], [requests], [formats], [{ today }], byDay, signups, active, failures] =
      await Promise.all([
        this.db.query<Row[]>(
          `SELECT COUNT(*) AS total, SUM(blocked) AS blocked,
             SUM(createdAt >= CURDATE() - INTERVAL ? DAY) AS recent FROM users WHERE isAdmin = 0`,
          [since],
        ),
        this.db.query<Row[]>(
          `SELECT COUNT(*) AS total, SUM(createdAt >= CURDATE() - INTERVAL ? DAY) AS recent,
             SUM(status = 'pending') AS pending, SUM(status = 'processing') AS processing,
             SUM(status = 'completed') AS completed, SUM(status = 'failed') AS failed
           FROM document_requests`,
          [since],
        ),
        this.db.query<Row[]>('SELECT COUNT(*) AS total, SUM(size) AS bytes FROM files'),
        this.db.query<Row[]>(
          `SELECT (SELECT COUNT(*) FROM document_requests WHERE createdAt > NOW() - INTERVAL 1 DAY)
             + (SELECT COUNT(*) FROM document_messages
                WHERE role = 'user' AND createdAt > NOW() - INTERVAL 1 DAY) AS lastDay`,
        ),
        this.db.query<Row[]>(
          `SELECT ${formatSums} FROM document_requests WHERE createdAt >= CURDATE() - INTERVAL ? DAY`,
          [since],
        ),
        this.db.query<{ today: string }[]>("SELECT DATE_FORMAT(CURDATE(), '%Y-%m-%d') AS today"),
        perDay('document_requests'),
        perDay('users', 'isAdmin = 0'),
        this.db.query<Row[]>(
          `SELECT u.id, CONCAT_WS(' ', u.firstName, u.name) AS name, COUNT(*) AS documents
           FROM document_requests r JOIN users u ON u.id = r.userId
           WHERE r.createdAt >= CURDATE() - INTERVAL ? DAY
           GROUP BY u.id, u.firstName, u.name ORDER BY documents DESC, name LIMIT 5`,
          [since],
        ),
        this.db.query<Row[]>(
          `SELECT r.id, u.id AS userId, CONCAT_WS(' ', u.firstName, u.name) AS name, r.error, r.createdAt
           FROM document_requests r JOIN users u ON u.id = r.userId
           WHERE r.status = 'failed' ORDER BY r.createdAt DESC LIMIT 5`,
        ),
      ]);

    const documentsByDay = new Map(byDay.map(({ day, count }) => [day, Number(count)]));
    const signupsByDay = new Map(signups.map(({ day, count }) => [day, Number(count)]));
    return {
      users: toNumbers(users),
      documents: toNumbers(documents),
      files: toNumbers(files),
      requests: toNumbers(requests),
      ai: {
        provider: this.config.get('AI_PROVIDER') === 'claude' ? 'claude' : 'openrouter',
        ready: Boolean(
          this.config.get(
            this.config.get('AI_PROVIDER') === 'claude' ? 'ANTHROPIC_API_KEY' : 'OPENROUTER_API_KEY',
          ),
        ),
      },
      formats: Object.entries(toNumbers(formats)).map(([format, count]) => ({ format, count })),
      days: lastDays(today, days).map((day) => ({
        day,
        documents: documentsByDay.get(day) ?? 0,
        signups: signupsByDay.get(day) ?? 0,
      })),
      active: active.map((user) => ({ ...user, documents: Number(user.documents) })),
      failures: failures.map((failure) => ({ ...failure, error: technicalCause(failure.error) })),
    };
  }
}

/**
 * Cause d'un échec, seulement si elle vient du service d'IA. Les autres messages peuvent citer
 * un nom de fichier ou une réponse de l'IA, qui restent privés.
 */
function technicalCause(error: string | number | null): string {
  const text = String(error ?? '');
  if (/^La clé \w+_API_KEY du serveur|la clé \w+_API_KEY manque côté serveur\.$/.test(text)) {
    return "La clé du service d'IA manque ou n'est pas valide.";
  }
  if (text.startsWith("La limite quotidienne des modèles d'IA gratuits")) {
    return "La limite quotidienne de l'IA gratuite est atteinte.";
  }
  if (/^(Le service d'IA est|Tous les modèles d'IA gratuits sont|Aucun modèle d'IA (gratuit n'est|n'a donné))/.test(text)) return "Le service d'IA était saturé ou indisponible.";
  return 'Échec lié à la demande.';
}

/** Les jours sans activité comptent aussi : le graphique ne saute aucune date. */
function lastDays(today: string, count: number): string[] {
  const end = Date.parse(`${today}T00:00:00Z`);
  return Array.from({ length: count }, (_, index) =>
    new Date(end - (count - 1 - index) * 86_400_000).toISOString().slice(0, 10),
  );
}
