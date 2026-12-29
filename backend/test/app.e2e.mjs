// Test de bout en bout : vrai serveur, vrai MySQL (base dédiée), fausse API Claude locale.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import mysql from 'mysql2/promise';

process.loadEnvFile();
const DB = 'askpilot_e2e_test';
const API = 'http://127.0.0.1:3999/api';
const { DB_HOST: host, DB_PORT: port, DB_USER: user, DB_PASSWORD: password } = process.env;

let db, claude, server, uploadDir;
const calls = { uploads: [], messages: [], deleted: [] };
let remoteFiles = {};
let replies = [];

function sse(res, message) {
  const send = (type, data) =>
    res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...data })}\n\n`);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  send('message_start', {
    message: {
      id: 'msg_1', type: 'message', role: 'assistant', model: 'claude-opus-5-6', content: [],
      stop_reason: null, stop_sequence: null, container: null,
      usage: { input_tokens: 10, output_tokens: 1 },
    },
  });
  message.content.forEach((block, index) => {
    const isText = block.type === 'text';
    send('content_block_start', { index, content_block: isText ? { type: 'text', text: '' } : block });
    if (isText) send('content_block_delta', { index, delta: { type: 'text_delta', text: block.text } });
    send('content_block_stop', { index });
  });
  send('message_delta', {
    delta: {
      stop_reason: message.stop_reason, stop_sequence: null,
      container: { id: 'container_1', expires_at: '2030-01-01T00:00:00Z' },
    },
    usage: { output_tokens: 20 },
  });
  send('message_stop', {});
  res.end();
}

const produced = (id) => ({
  type: 'bash_code_execution_tool_result',
  tool_use_id: 'srvtoolu_1',
  content: {
    type: 'bash_code_execution_result', stdout: '', stderr: '', return_code: 0,
    content: [{ type: 'bash_code_execution_output', file_id: id }],
  },
});
const text = (value) => ({ type: 'text', text: value });

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), 'askpilot-'));
  db = await mysql.createConnection({ host, port: Number(port), user, password });
  await db.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db.query(`CREATE DATABASE ${DB} CHARACTER SET utf8mb4`);

  claude = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const { pathname } = new URL(req.url, 'http://x');
    const json = (value) => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (pathname === '/v1/messages') {
      calls.messages.push(JSON.parse(body));
      return sse(res, replies.shift());
    }
    if (req.method === 'POST') {
      const id = `file_in_${calls.uploads.length}`;
      calls.uploads.push(body.toString('utf8'));
      return json({ id, type: 'file' });
    }
    const [, id, content] = pathname.match(/^\/v1\/files\/(\w+)(\/content)?$/);
    if (req.method === 'DELETE') {
      calls.deleted.push(id);
      return json({ id, type: 'file_deleted' });
    }
    if (content) return res.end(`contenu de ${id}`);
    json({ id, type: 'file', filename: remoteFiles[id] });
  }).listen(3998, '127.0.0.1');

  server = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...process.env, PORT: '3999', DB_NAME: DB, DB_SYNCHRONIZE: 'true', UPLOAD_DIR: uploadDir,
      ANTHROPIC_API_KEY: 'test', ANTHROPIC_BASE_URL: 'http://127.0.0.1:3998',
      MAX_DOCUMENTS_PER_DAY: '4', MAX_REQUESTS_PER_MINUTE: '100', AI_MODEL: 'claude-opus-5-6', AI_PROVIDER: 'claude',
    },
    stdio: ['ignore', process.env.DEBUG ? 'inherit' : 'ignore', 'inherit'],
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${API}/auth/me`).catch(() => null)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Le serveur n'a pas démarré");
});

after(async () => {
  server?.kill();
  claude?.close();
  await db?.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db?.end();
  await rm(uploadDir, { recursive: true, force: true });
});

const post = (path, body, cookie) =>
  fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });

const profile = {
  lastName: 'Traoré', firstName: 'Awa Marie', phone: '+225 07 00 00 00 01',
  email: 'awa@test.ci', password: 'motdepasse',
};

async function signUp(fields) {
  const res = await post('/auth/register', { ...profile, ...fields });
  assert.equal(res.status, 201);
  assert.match(res.headers.get('set-cookie'), /HttpOnly/);
  return res.headers.get('set-cookie').split(';')[0];
}

function submit(cookie, { formats = 'docx', title = 'Facture', files = [] } = {}) {
  const form = new FormData();
  form.set('title', title);
  form.set('instructions', 'Une facture pour Koné');
  form.set('formats', formats);
  for (const [field, name, type] of files) form.append(field, new Blob(['x'], { type }), name);
  return fetch(`${API}/documents`, { method: 'POST', headers: { cookie }, body: form });
}

async function finished(cookie, id) {
  for (let i = 0; i < 100; i++) {
    const doc = await (await fetch(`${API}/documents/${id}`, { headers: { cookie } })).json();
    if (['completed', 'failed'].includes(doc.status)) return doc;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('Génération jamais terminée');
}

let awa;

test('compte : inscription, doublon, connexion, accès protégé', async () => {
  awa = await signUp();
  const refused = async (fields, status, message) => {
    const res = await post('/auth/register', { ...profile, ...fields });
    assert.equal(res.status, status);
    assert.match(String((await res.json()).message), message);
  };
  await refused({ email: 'AWA@test.ci', phone: '+2250700000009' }, 409, /e-mail/);
  await refused({ email: 'b@test.ci', phone: '00225 07.00.00.00.01' }, 409, /numéro/);
  await refused({ email: 'b@test.ci', phone: '0700000001' }, 400, /indicatif/);
  await refused({ email: 'b@test.ci', phone: '+2250700000009', firstName: ' ' }, 400, /prénoms/);

  const login = async (identifier, password = 'motdepasse') =>
    (await post('/auth/login', { identifier, password })).status;
  assert.equal(await login(' AWA@test.ci'), 200);
  assert.equal(await login('+225 07-00-00-00-01'), 200);
  assert.equal(await login('002250700000001'), 200);
  assert.equal(await login('+2250700000001', 'mauvais'), 401);
  assert.equal(await login('+2250700000008'), 401);
  assert.equal(await login('07 00 00 00 01'), 200); // sans indicatif
  await signUp({ email: 'lea@test.fr', phone: '+33612345678' });
  assert.equal(await login('06 12 34 56 78'), 200);
  // Même numéro local dans un autre pays : l'indicatif devient nécessaire.
  await signUp({ email: 'luc@test.fr', phone: '+33700000001' });
  assert.equal(await login('07 00 00 00 01'), 409);
  assert.equal(await login({ $ne: '@' }), 400);
  assert.equal((await fetch(`${API}/documents`)).status, 401);
  const me = await (await fetch(`${API}/auth/me`, { headers: { cookie: awa } })).json();
  assert.deepEqual(Object.keys(me).sort(), ['email', 'firstName', 'id', 'lastName', 'name', 'phone']);
  assert.equal(me.name, 'Awa Marie Traoré');
});

test('profil : modification, doublons refusés, champs protégés', async () => {
  const cookie = await signUp({ email: 'moi@test.ci', phone: '+2250500000001' });
  const update = async (fields, as = cookie) => {
    const { password: _, ...info } = profile;
    const res = await fetch(`${API}/auth/me`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json', cookie: as },
      body: JSON.stringify({ ...info, email: 'moi@test.ci', phone: '+2250500000001', ...fields }),
    });
    return [res.status, await res.json()];
  };
  const [status, me] = await update({
    lastName: ' Koné ', firstName: 'Ali', phone: '+226 70 12 34 56', email: 'ALI@test.bf',
    id: 'autre', passwordHash: 'x',
  });
  assert.equal(status, 200);
  assert.deepEqual([me.name, me.phone, me.email], ['Ali Koné', '+22670123456', 'ali@test.bf']);
  assert.equal((await post('/auth/login', { identifier: '70 12 34 56', password: 'motdepasse' })).status, 200);

  const [dupMail, mail] = await update({ email: 'awa@test.ci' });
  assert.equal(dupMail, 409);
  assert.match(mail.message, /e-mail/);
  const [dupPhone, phone] = await update({ phone: '+2250700000001' });
  assert.equal(dupPhone, 409);
  assert.match(phone.message, /numéro/);
  assert.equal((await update({ lastName: ' ' }))[0], 400);
  assert.equal((await update({}, ''))[0], 401);
});

test('mot de passe : changé par son propriétaire, autres sessions fermées', async () => {
  const cookie = await signUp({ email: 'mdp@test.ci', phone: '+2250500000077' });
  const login = (password) => post('/auth/login', { identifier: 'mdp@test.ci', password });
  const other = (await login('motdepasse')).headers.get('set-cookie').split(';')[0];
  const change = (currentPassword, newPassword, as = cookie) =>
    post('/auth/me/password', { currentPassword, newPassword }, as);
  assert.equal((await change('mauvais', 'nouveau-mdp')).status, 400);
  assert.equal((await change('motdepasse', 'court')).status, 400);
  assert.equal((await change('motdepasse', 'motdepasse')).status, 400);
  assert.equal((await change('motdepasse', 'nouveau-mdp', '')).status, 401);

  const changed = await change('motdepasse', 'nouveau-mdp');
  assert.equal(changed.status, 200);
  assert.ok(!('passwordHash' in (await changed.json())));
  const me = async (as) => (await fetch(`${API}/auth/me`, { headers: { cookie: as } })).status;
  assert.equal(await me(changed.headers.get('set-cookie').split(';')[0]), 200);
  assert.equal(await me(other), 401);
  assert.equal((await login('motdepasse')).status, 401);
  assert.equal((await login('nouveau-mdp')).status, 200);
});

test('génération avec modèle : reprise après pause, relance du format manquant, téléchargement', async () => {
  remoteFiles = { file_a: 'Facture.docx', file_b: 'Facture.docx', file_c: 'Facture.pdf' };
  replies = [
    { stop_reason: 'pause_turn', content: [text('Je lis le modèle.'), produced('file_a')] },
    { stop_reason: 'end_turn', content: [produced('file_b'), text('Word prêt.')] },
    { stop_reason: 'end_turn', content: [produced('file_c'), text('Facture livrée.')] },
  ];
  const created = await submit(awa, {
    formats: 'docx,pdf',
    files: [
      ['template', 'modèle été.docx', 'application/octet-stream'],
      ['sources', 'logo.png', 'image/png'],
    ],
  });
  assert.equal(created.status, 201);
  const doc = await finished(awa, (await created.json()).id);
  assert.equal(doc.status, 'completed', doc.error);
  assert.equal(doc.summary, 'Facture livrée.');
  assert.ok(doc.files.some((f) => f.kind === 'template' && f.name === 'modèle été.docx'));
  assert.ok(doc.files.every((f) => !('storageKey' in f)));

  const outputs = doc.files.filter((f) => f.kind === 'output');
  assert.deepEqual(outputs.map((f) => f.name).sort(), ['Facture.docx', 'Facture.pdf']);
  const docx = outputs.find((f) => f.name.endsWith('docx'));
  const file = await fetch(`${API}/files/${docx.id}`, { headers: { cookie: awa } });
  assert.match(file.headers.get('content-disposition'), /attachment.*Facture\.docx/);
  assert.equal(await file.text(), 'contenu de file_b'); // la version corrigée

  const [first, second, third] = calls.messages;
  assert.deepEqual(first.container.skills.map((s) => s.skill_id), ['docx', 'pdf']);
  assert.deepEqual(first.messages[0].content.map((b) => b.type), ['container_upload', 'container_upload', 'image', 'text']);
  assert.equal(second.container.id, 'container_1');
  assert.match(third.messages.at(-1).content, /\.pdf/);
  assert.match(calls.uploads[0], /modele_modèle été\.docx/);
  assert.deepEqual([...calls.deleted].sort(), ['file_a', 'file_b', 'file_c', 'file_in_0', 'file_in_1']);
});

test('un autre compte ne voit ni le document ni le fichier', async () => {
  const [doc] = await (await fetch(`${API}/documents`, { headers: { cookie: awa } })).json();
  const eve = await signUp({ email: 'eve@test.ci', phone: '+2250700000002' });
  const as = { headers: { cookie: eve } };
  assert.deepEqual(await (await fetch(`${API}/documents`, as)).json(), []);
  assert.equal((await fetch(`${API}/documents/${doc.id}`, as)).status, 404);
  assert.equal((await fetch(`${API}/files/${doc.files[0].id}`, as)).status, 404);
  assert.equal((await fetch(`${API}/documents/${doc.id}`, { ...as, method: 'DELETE' })).status, 404);
});

test('échec puis relance, suppression des fichiers sur le disque', async () => {
  remoteFiles = { file_d: 'Note.txt' };
  replies = [
    { stop_reason: 'refusal', content: [] },
    { stop_reason: 'end_turn', content: [produced('file_d'), text('Voilà.')] },
  ];
  const { id } = await (await submit(awa, { formats: 'txt' })).json();
  assert.equal((await finished(awa, id)).status, 'failed');
  assert.equal((await post(`/documents/${id}/retry`, {}, awa)).status, 200);
  assert.equal((await finished(awa, id)).status, 'completed');
  assert.equal((await post(`/documents/${id}/retry`, {}, awa)).status, 409);

  const count = (await readdir(uploadDir)).length;
  const res = await fetch(`${API}/documents/${id}`, { method: 'DELETE', headers: { cookie: awa } });
  assert.equal(res.status, 204);
  assert.equal((await readdir(uploadDir)).length, count - 1);
});

test('demande invalide refusée sans laisser de fichier, puis limite par jour', async () => {
  const count = (await readdir(uploadDir)).length;
  const files = [['sources', 'a.csv', 'text/csv']];
  assert.equal((await submit(awa, { formats: 'exe', files })).status, 400);
  assert.equal((await submit(awa, { title: ' ', files })).status, 400);
  assert.equal((await readdir(uploadDir)).length, count);

  remoteFiles = { file_e: 'x.md' };
  replies = Array.from({ length: 3 }, () => ({ stop_reason: 'end_turn', content: [produced('file_e'), text('ok')] }));
  for (let i = 0; i < 3; i++) {
    const res = await submit(awa, { formats: 'md' });
    assert.equal(res.status, 201);
    await finished(awa, (await res.json()).id);
  }
  assert.equal((await submit(awa, { formats: 'md' })).status, 429);
});

test('conversation : amélioration, question, format ajouté, échec sans perte', async () => {
  const cookie = await signUp({ email: 'chat@test.ci', phone: '+2250500000002' });
  const say = (id, content, as = cookie) => post(`/documents/${id}/messages`, { content }, as);
  const names = (doc) => doc.files.filter((f) => f.kind === 'output').map((f) => f.name).sort();
  remoteFiles = { f1: 'Note.docx', f2: 'Note v2.docx', f3: 'Note.pdf' };
  replies = [{ stop_reason: 'end_turn', content: [produced('f1'), text('Voici la note.')] }];
  const { id } = await (await submit(cookie)).json();
  assert.equal((await finished(cookie, id)).status, 'completed');
  const onDisk = (await readdir(uploadDir)).length;

  // Le fichier amélioré remplace l'ancien, même renommé.
  replies = [{ stop_reason: 'end_turn', content: [produced('f2'), text('Titre changé.')] }];
  calls.uploads.length = calls.messages.length = 0;
  const sent = await say(id, ' Change le titre ');
  assert.equal(sent.status, 201);
  assert.equal((await say(id, 'Encore')).status, 409);
  let doc = await finished(cookie, id);
  assert.deepEqual(names(doc), ['Note v2.docx']);
  assert.deepEqual(doc.messages.map((m) => [m.role, m.content]), [['user', 'Change le titre'], ['assistant', 'Titre changé.']]);
  assert.equal(doc.summary, 'Voici la note.');
  assert.equal((await readdir(uploadDir)).length, onDisk);
  assert.match(calls.uploads[0], /actuel1_Note\.docx[^]*contenu de f1/);
  const prompt = calls.messages[0].messages[0].content.at(-1).text;
  assert.match(prompt, /Toi : Voici la note\.[^]*<amelioration>\nChange le titre\n/);

  // Une question ne touche pas aux fichiers.
  replies = [{ stop_reason: 'end_turn', content: [text('Deux pages.')] }];
  await say(id, 'Combien de pages ?');
  doc = await finished(cookie, id);
  assert.deepEqual(names(doc), ['Note v2.docx']);
  assert.equal(doc.messages.at(-1).content, 'Deux pages.');

  replies = [
    { stop_reason: 'end_turn', content: [produced('f3'), text('PDF ajouté.')] },
    { stop_reason: 'end_turn', content: [text('Word inchangé.')] },
  ];
  await say(id, 'Ajoute un PDF');
  doc = await finished(cookie, id);
  assert.deepEqual(names(doc), ['Note v2.docx', 'Note.pdf']);
  assert.deepEqual(doc.formats, ['docx', 'pdf']);

  // Un échec garde le document et s'affiche dans la conversation.
  replies = [{ stop_reason: 'refusal', content: [] }];
  assert.equal((await say(id, 'Refais tout')).status, 429); // 1 document + 3 messages
  await db.query(`UPDATE ${DB}.document_messages SET createdAt = '2020-01-01' WHERE content = 'Change le titre'`);
  assert.equal((await say(id, 'Refais tout')).status, 201);
  doc = await finished(cookie, id);
  assert.equal(doc.status, 'completed');
  assert.equal(doc.messages.at(-1).role, 'error');
  assert.deepEqual(names(doc), ['Note v2.docx', 'Note.pdf']);

  assert.equal((await say(id, 'Bonjour', awa)).status, 404);
  assert.equal((await say(id, '  ')).status, 400);
  assert.equal((await fetch(`${API}/documents/${id}`, { method: 'DELETE', headers: { cookie } })).status, 204);
});

test('ajout de types après la livraison : seuls les nouveaux fichiers changent', async () => {
  const cookie = await signUp({ email: 'types@test.ci', phone: '+2250500000003' });
  const add = (id, addedFormats) => post(`/documents/${id}/messages`, { content: 'Ajoute ces types', addedFormats }, cookie);
  const outputs = (doc) => doc.files.filter((f) => f.kind === 'output');
  remoteFiles = { g1: 'Note.docx', g2: 'Note.docx', g3: 'Note.xlsx', g4: 'Note.pdf' };
  replies = [{ stop_reason: 'end_turn', content: [produced('g1'), text('Voici.')] }];
  const { id } = await (await submit(cookie)).json();
  const [word] = outputs(await finished(cookie, id));

  assert.equal((await add(id, ['docx'])).status, 409);
  assert.equal((await add(id, ['exe'])).status, 400);
  assert.equal((await add(id, [])).status, 400);

  // L'IA relivre le Word par erreur et oublie le PDF : le premier est ignoré, le second réclamé.
  calls.messages.length = 0;
  replies = [
    { stop_reason: 'end_turn', content: [produced('g2'), produced('g3'), text('Excel prêt.')] },
    { stop_reason: 'end_turn', content: [produced('g4'), text('Excel et PDF prêts.')] },
  ];
  assert.equal((await add(id, ['xlsx', 'pdf'])).status, 201);
  let doc = await finished(cookie, id);
  assert.deepEqual(doc.formats, ['docx', 'xlsx', 'pdf']);
  assert.deepEqual(outputs(doc).map((f) => f.name).sort(), ['Note.docx', 'Note.pdf', 'Note.xlsx']);
  assert.ok(outputs(doc).some((f) => f.id === word.id));
  assert.match(calls.messages[0].messages[0].content.at(-1).text, /<formats_a_ajouter>\.xlsx, \.pdf</);
  assert.match(calls.messages[1].messages.at(-1).content, /formats[^:]*: \.pdf\./);

  // Jamais livré : l'erreur est dite, rien n'est perdu ni ajouté.
  replies = [1, 2].map(() => ({ stop_reason: 'end_turn', content: [text('Impossible.')] }));
  await add(id, ['pptx']);
  doc = await finished(cookie, id);
  assert.equal(doc.messages.at(-1).role, 'error');
  assert.deepEqual(doc.formats, ['docx', 'xlsx', 'pdf']);
  assert.equal(outputs(doc).length, 3);
});
