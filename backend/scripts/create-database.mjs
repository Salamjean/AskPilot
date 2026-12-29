// Crée la base si elle n'existe pas. Ne touche à aucune base existante.
import mysql from 'mysql2/promise';

try {
  process.loadEnvFile();
} catch {
  console.error('Fichier .env introuvable : copiez .env.example vers .env.');
  process.exit(1);
}
const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;
if (!/^\w+$/.test(DB_NAME ?? '')) throw new Error('DB_NAME invalide');

const connection = await mysql.createConnection({
  host: DB_HOST,
  port: Number(DB_PORT),
  user: DB_USER,
  password: DB_PASSWORD,
});
await connection.query(
  `CREATE DATABASE IF NOT EXISTS \`${DB_NAME}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
);
await connection.end();
console.log(`Base "${DB_NAME}" prête.`);
