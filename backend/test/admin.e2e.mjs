// Administration : vrai serveur, vrai MySQL (base dédiée, créée par les migrations).
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import mysql from 'mysql2/promise';

process.loadEnvFile();
const DB = 'askpilot_admin_test';
const API = 'http://127.0.0.1:3985/api';
const { DB_HOST: host, DB_PORT: port, DB_USER: user, DB_PASSWORD: password } = process.env;
const env = { ...process.env, DB_NAME: DB };

let db, server, uploadDir;

before(async () => {
  db = await mysql.createConnection({ host, port, user, password });
  await db.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db.query(`CREATE DATABASE ${DB} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`);
  await db.query(`USE ${DB}`);
  uploadDir = await mkdtemp(join(tmpdir(), 'askpilot-admin-'));
  server = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...env, PORT: '3985', DB_SYNCHRONIZE: 'false', UPLOAD_DIR: uploadDir, WORKER_CONCURRENCY: '0',
      MAX_DOCUMENTS_PER_DAY: '3', MAX_REQUESTS_PER_MINUTE: '100',
    },
    stdio: ['ignore', process.env.DEBUG ? 'inherit' : 'ignore', 'inherit'],
  });
  for (let i = 0; i < 150; i++) {
    if (await fetch(`${API}/auth/me`).catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Le serveur n'a pas démarré");
});

after(async () => {
  server?.kill();
  await db?.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db?.end();
  await rm(uploadDir, { recursive: true, force: true });
});

async function call(method, path, { cookie, body } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { ...(body && { 'content-type': 'application/json' }), ...(cookie && { cookie }) },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    data: res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    rawCookie: res.headers.get('set-cookie'),
  };
}

const signUp = (email, phone) =>
  call('POST', '/auth/register', {
    body: { lastName: 'Traoré', firstName: 'Awa', phone, email, password: 'motdepasse' },
  });

function submit(cookie, title = 'Facture') {
  const form = new FormData();
  form.set('title', title);
  form.set('instructions', 'Une facture');
  form.set('formats', 'docx,pdf');
  form.append('sources', new Blob(['donnees']), 'données.txt');
  return fetch(`${API}/documents`, { method: 'POST', headers: { cookie }, body: form });
}

const runAdminScript = (lines) =>
  new Promise((resolve) => {
    const child = spawn(process.execPath, ['scripts/create-admin.mjs'], { env });
    let output = '';
    child.stdout.on('data', (chunk) => (output += chunk));
    child.stderr.on('data', (chunk) => (output += chunk));
    child.on('close', (code) => resolve({ code, output }));
    child.stdin.end(lines.join('\n') + '\n');
  });

let admin, awa, awaId;
const as = (cookie) => (method, path, body) => call(method, path, { cookie, body });

test('création du compte administrateur et connexion séparée', async () => {
  assert.equal((await runAdminScript(['chef@test.ci', 'Chef', 'court', 'court'])).code, 1);
  const { code, output } = await runAdminScript(['Chef@test.ci', 'Chef', 'motdepasse-admin', 'motdepasse-admin']);
  assert.equal(code, 0, output);
  assert.ok(!output.includes('motdepasse-admin'));

  const user = await signUp('awa@test.ci', '+2250700000001');
  awa = user.cookie;
  awaId = user.data.id;

  const login = (identifier, pass) =>
    call('POST', '/admin/login', { body: { identifier, password: pass } });
  assert.equal((await login('awa@test.ci', 'motdepasse')).status, 401);
  assert.equal((await login('chef@test.ci', 'mauvais')).status, 401);
  const ok = await login('chef@test.ci', 'motdepasse-admin');
  assert.equal(ok.status, 200);
  assert.match(ok.rawCookie, /HttpOnly/);
  assert.match(ok.rawCookie, /SameSite=Strict/);
  assert.match(ok.rawCookie, /Path=\/api\/admin/);
  assert.deepEqual(Object.keys(ok.data).sort(), ['admins', 'email', 'id', 'name', 'unread']);
  assert.equal(ok.data.admins, 1);
  admin = as(ok.cookie);
});

test('toutes les routes refusent un visiteur, un utilisateur et une session du site', async () => {
  const id = randomUUID();
  const routes = [
    ['GET', '/admin/me'], ['GET', '/admin/stats'], ['GET', '/admin/users'], ['GET', `/admin/users/${id}`],
    ['PATCH', `/admin/users/${id}`], ['POST', `/admin/users/${id}/password`], ['DELETE', `/admin/users/${id}`],
    ['GET', '/admin/documents'], ['POST', `/admin/documents/${id}/retry`],
    ['POST', `/admin/documents/${id}/cancel`], ['DELETE', `/admin/documents/${id}`],
    ['GET', '/admin/messages'], ['PATCH', `/admin/messages/${id}`],
    ['DELETE', `/admin/messages/${id}`], ['GET', '/admin/settings'], ['PUT', '/admin/settings'],
  ];
  // La session du site d'un administrateur, placée dans le cookie d'administration, ne suffit pas non plus.
  const site = await call('POST', '/auth/login', {
    body: { identifier: 'chef@test.ci', password: 'motdepasse-admin' },
  });
  const cookies = [undefined, awa, awa.replace('askpilot_session', 'askpilot_admin'),
    site.cookie.replace('askpilot_session', 'askpilot_admin')];
  for (const cookie of cookies) {
    for (const [method, path] of routes) {
      assert.equal((await call(method, path, { cookie })).status, 401, `${method} ${path}`);
    }
  }
});

test('utilisateurs : recherche, limite, suspension, mot de passe', async () => {
  const other = await signUp('100%@test.ci', '+2250700000002');
  const search = async (text, filter = 'all') =>
    (await admin('GET', `/admin/users?filter=${filter}&search=${encodeURIComponent(text)}`)).data.items.map((u) => u.email);
  assert.deepEqual(await search('traoré awa'), ['100%@test.ci', 'awa@test.ci']);
  assert.deepEqual(await search('%'), ['100%@test.ci']);
  assert.deepEqual(await search('', 'admin'), ['chef@test.ci']);
  assert.deepEqual(await search('chef'), []);
  assert.equal((await admin('GET', '/admin/users')).data.total, 2);
  assert.ok(!JSON.stringify((await admin('GET', '/admin/users')).data).includes('passwordHash'));
  assert.equal((await admin('GET', '/admin/users?page=0')).status, 400);

  assert.equal((await admin('PATCH', `/admin/users/${awaId}`, { dailyLimit: 1 })).data.dailyLimit, 1);
  assert.equal((await admin('PATCH', `/admin/users/${awaId}`, { dailyLimit: -1 })).status, 400);
  assert.equal((await submit(awa)).status, 201);
  assert.equal((await submit(awa)).status, 429);
  assert.equal((await admin('PATCH', `/admin/users/${awaId}`, { dailyLimit: null })).data.dailyLimit, null);
  assert.equal((await submit(awa, 'Devis')).status, 201);

  await admin('PATCH', `/admin/users/${other.data.id}`, { blocked: true });
  assert.equal((await call('GET', '/auth/me', { cookie: other.cookie })).status, 401);
  const blocked = await call('POST', '/auth/login', { body: { identifier: '100%@test.ci', password: 'motdepasse' } });
  assert.equal(blocked.status, 403);
  await admin('PATCH', `/admin/users/${other.data.id}`, { blocked: false });
  assert.equal((await call('GET', '/auth/me', { cookie: other.cookie })).status, 200);

  const { data } = await admin('POST', `/admin/users/${other.data.id}/password`);
  assert.equal(data.password.length, 12);
  assert.equal((await call('GET', '/auth/me', { cookie: other.cookie })).status, 401);
  assert.equal(
    (await call('POST', '/auth/login', { body: { identifier: '100%@test.ci', password: data.password } })).status, 200,
  );
});

test('documents : contenu privé, annulation, relance, suppression', async () => {
  assert.equal((await admin('GET', '/admin/documents?search=devis')).data.total, 0);
  const { data } = await admin('GET', '/admin/documents?search=awa@&filter=running');
  assert.equal(data.total, 2);
  assert.deepEqual(Object.keys(data.items[0]).sort(), ['createdAt', 'formats', 'id', 'status', 'user']);
  const [{ id, user: owner }] = data.items;
  assert.equal(owner.name, 'Awa Traoré');
  // Ni titre, ni texte, ni fichier, par aucune adresse.
  const [{ id: fileId }] = (await call('GET', `/documents/${id}`, { cookie: awa })).data.files;
  assert.equal((await admin('GET', `/admin/documents/${id}`)).status, 404);
  assert.equal((await admin('GET', `/admin/files/${fileId}`)).status, 404);
  assert.equal((await admin('GET', `/files/${fileId}`)).status, 401);
  for (const path of ['/admin/documents', `/admin/users/${awaId}`, '/admin/stats']) {
    assert.doesNotMatch(JSON.stringify((await admin('GET', path)).data), /Devis|Une facture|données/);
  }

  assert.equal((await admin('POST', `/admin/documents/${id}/retry`)).status, 409);
  assert.equal((await admin('POST', `/admin/documents/${id}/cancel`)).status, 204);
  const cancelled = (await call('GET', `/documents/${id}`, { cookie: awa })).data;
  assert.equal(cancelled.status, 'failed');
  assert.match(cancelled.error, /annulée/);
  assert.equal((await admin('POST', `/admin/documents/${id}/cancel`)).status, 409);
  assert.equal((await admin('POST', `/admin/documents/${id}/retry`)).status, 204);
  await admin('POST', `/admin/documents/${id}/cancel`);

  const stats = (await admin('GET', '/admin/stats?days=7')).data;
  assert.equal(stats.users.total, 2);
  assert.equal(stats.documents.total, 2);
  assert.equal(stats.documents.failed, 1);
  assert.equal(stats.requests.lastDay, 2);
  assert.equal(stats.days.length, 7);
  assert.equal(stats.days.at(-1).documents, 2);
  assert.equal(stats.days.at(-1).signups, 2);
  assert.equal(stats.formats.find((f) => f.format === 'pdf').count, 2);
  assert.equal(stats.active[0].name, 'Awa Traoré');
  assert.equal(stats.failures[0].name, 'Awa Traoré');
  for (const [error, shown] of [
    ['Le modèle « Contrat Koné.docx » est illisible.', /^Échec lié à la demande\.$/],
    ["La clé OPENROUTER_API_KEY du serveur n'est pas valide.", /^La clé/],
    ["La limite quotidienne des modèles d'IA gratuits est atteinte. Réessayez demain.", /^La limite/],
    ["Tous les modèles d'IA gratuits sont saturés ou trop lents. Relancez dans quelques minutes.", /saturé/],
  ]) {
    await db.query('UPDATE document_requests SET error = ? WHERE id = ?', [error, id]);
    assert.match((await admin('GET', '/admin/stats')).data.failures[0].error, shown);
  }
  assert.equal((await admin('GET', '/admin/stats?days=5')).status, 400);

  assert.equal((await admin('DELETE', `/admin/documents/${id}`)).status, 204);
  assert.equal((await readdir(uploadDir)).length, 1);
});

test('réglages : inscriptions, rédaction et limite du site', async () => {
  const initial = (await admin('GET', '/admin/settings')).data;
  assert.equal(initial.dailyLimit, 3);
  assert.match(initial.contactPhone, /^\+225/);
  const open = { ...initial, contactEmail: null, contactPhone: null, contactPhone2: null };
  await admin('PUT', '/admin/settings', { ...open, signupsOpen: false, documentsOpen: false });
  assert.equal((await signUp('non@test.ci', '+2250700000003')).status, 403);
  assert.equal((await submit(awa)).status, 403);
  assert.equal((await readdir(uploadDir)).length, 1); // fichier reçu puis effacé
  await admin('PUT', '/admin/settings', { ...open, dailyLimit: 1 });
  assert.equal((await submit(awa)).status, 429);
  assert.equal((await admin('PUT', '/admin/settings', { ...open, dailyLimit: 1.5 })).status, 400);

  // Coordonnées publiques : visibles sans connexion, vidées avec un champ vide.
  await admin('PUT', '/admin/settings', { ...open, contactEmail: ' info@test.ci ', contactPhone: '+225 07 00 00 00 01' });
  assert.deepEqual((await call('GET', '/contact')).data, { email: 'info@test.ci', phone: '+225 07 00 00 00 01', phone2: null });
  assert.equal((await admin('PUT', '/admin/settings', { ...open, contactEmail: 'faux' })).status, 400);
  assert.equal((await admin('PUT', '/admin/settings', { ...open, contactPhone: '0700000001' })).status, 400);
  await admin('PUT', '/admin/settings', { ...open, contactEmail: '', contactPhone: '' });
  assert.deepEqual((await call('GET', '/contact')).data, { email: null, phone: null, phone2: null });
});

test('formulaire de contact : envoi public, lecture et suppression par l’administrateur', async () => {
  const send = (fields) =>
    call('POST', '/contact', { body: { name: ' Léa ', replyTo: 'lea@test.fr', content: '<b>Bonjour</b>', ...fields } });
  assert.equal((await send()).status, 204);
  assert.equal((await send({ replyTo: '+225 07 00 00 00 01', isRead: true })).status, 204);
  assert.equal((await send({ replyTo: 'nimporte' })).status, 400);
  assert.equal((await send({ content: ' ' })).status, 400);
  assert.equal((await admin('GET', '/admin/me')).data.unread, 2);

  const { data } = await admin('GET', '/admin/messages?search=lea@');
  assert.equal(data.total, 1);
  assert.equal(data.items[0].name, 'Léa');
  assert.equal(data.items[0].content, '<b>Bonjour</b>');
  assert.equal((await admin('PATCH', `/admin/messages/${data.items[0].id}`, { isRead: true })).status, 204);
  assert.equal((await admin('GET', '/admin/messages?filter=unread')).data.total, 1);
  assert.equal((await admin('DELETE', `/admin/messages/${data.items[0].id}`)).status, 204);
  assert.equal((await admin('GET', '/admin/messages')).data.total, 1);
});

test('suppression d’un compte avec ses fichiers, administrateur protégé', async () => {
  const me = (await admin('GET', '/admin/me')).data;
  assert.equal((await admin('DELETE', `/admin/users/${me.id}`)).status, 409);
  assert.equal((await admin('PATCH', `/admin/users/${me.id}`, { blocked: true })).status, 409);
  await db.query("UPDATE document_requests SET status = 'processing'");
  assert.equal((await admin('DELETE', `/admin/users/${awaId}`)).status, 409);
  await db.query("UPDATE document_requests SET status = 'pending'");
  assert.equal((await admin('DELETE', `/admin/users/${awaId}`)).status, 204);
  assert.deepEqual(await readdir(uploadDir), []);
  assert.equal((await call('GET', '/auth/me', { cookie: awa })).status, 401);

  // Rôle retiré : la session ouverte ne marche plus.
  await db.query('UPDATE users SET isAdmin = 0 WHERE id = ?', [me.id]);
  assert.equal((await admin('GET', '/admin/me')).status, 401);
});
