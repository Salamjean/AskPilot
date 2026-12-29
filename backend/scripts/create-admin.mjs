// Crée un compte administrateur, ou donne ce rôle à un compte existant.
//   npm run admin
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import { randomUUID } from 'node:crypto';
import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';

try {
  process.loadEnvFile();
} catch {
  console.error('Fichier .env introuvable.');
  process.exit(1);
}
const { DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME } = process.env;

// Le mot de passe ne s'affiche pas pendant la saisie.
let hidden = false;
const output = new Writable({
  write(chunk, _encoding, done) {
    if (!hidden) process.stdout.write(chunk);
    done();
  },
});
const lines = createInterface({ input: process.stdin, output, terminal: process.stdin.isTTY });
const answers = lines[Symbol.asyncIterator]();
async function ask(question, { secret = false } = {}) {
  process.stdout.write(question);
  hidden = secret;
  const { value = '' } = await answers.next();
  hidden = false;
  if (secret) process.stdout.write('\n');
  return value;
}

let connection;
try {
  connection = await mysql.createConnection({
    host: DB_HOST,
    port: Number(DB_PORT ?? 3306),
    user: DB_USER,
    password: DB_PASSWORD,
    database: DB_NAME,
  });
  const [columns] = await connection.query("SHOW COLUMNS FROM users LIKE 'isAdmin'").catch(() => [[]]);
  if (columns.length === 0) throw new Error("Démarrez d'abord le site une fois : il prépare la base.");

  const email = (await ask('E-mail : ')).trim().toLowerCase();
  if (!/^\S+@\S+\.\S+$/.test(email) || email.length > 190) throw new Error('Adresse e-mail invalide.');
  const [[existing]] = await connection.execute('SELECT id FROM users WHERE email = ?', [email]);
  const name = existing ? null : (await ask('Nom : ')).trim().slice(0, 100);
  if (name === '') throw new Error('Le nom est requis.');
  const password = await ask('Mot de passe (12 caractères au minimum, invisible) : ', { secret: true });
  if (password.length < 12 || Buffer.byteLength(password) > 72) {
    throw new Error('Le mot de passe doit contenir de 12 à 72 caractères.');
  }
  if (password !== (await ask('Encore une fois : ', { secret: true }))) {
    throw new Error('Les deux mots de passe ne sont pas identiques.');
  }

  const hash = await bcrypt.hash(password, 12);
  if (existing) {
    await connection.execute(
      'UPDATE users SET isAdmin = 1, blocked = 0, passwordHash = ? WHERE id = ?',
      [hash, existing.id],
    );
  } else {
    await connection.execute(
      'INSERT INTO users (id, name, email, passwordHash, isAdmin) VALUES (?, ?, ?, ?, 1)',
      [randomUUID(), name, email, hash],
    );
  }
  console.log(`${email} est administrateur. Connexion : /admin/link`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  lines.close();
  await connection?.end();
}
