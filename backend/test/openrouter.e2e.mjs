// Bascule entre modèles gratuits : vrai serveur, vrai MySQL (base dédiée), faux OpenRouter local.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import JSZip from 'jszip';
import mysql from 'mysql2/promise';
import { OfficeDocument } from '../dist/ai/files/office-xml.js';
import { render } from '../dist/ai/files/render.js';

process.loadEnvFile();
const DB = 'askpilot_e2e_openrouter';
const API = 'http://127.0.0.1:3997/api';
const { DB_HOST: host, DB_PORT: port, DB_USER: user, DB_PASSWORD: password } = process.env;

let db, openrouter, server, uploadDir, cookie;
let calls = [];
/** Comportement de chaque modèle : (res) => void */
let behave = {};

const chunk = (res, value) => res.write(`data: ${JSON.stringify(value)}\n\n`);
const answer = (value, finish = 'stop') => (res) => {
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  res.write(': OPENROUTER PROCESSING\n\n');
  chunk(res, { choices: [{ delta: { reasoning: 'Je réfléchis' } }] });
  // Coupé au milieu : vérifie aussi la lecture du flux.
  for (let i = 0; i < text.length; i += 50) chunk(res, { choices: [{ delta: { content: text.slice(i, i + 50) } }] });
  chunk(res, { choices: [{ delta: {}, finish_reason: finish }] });
  res.end('data: [DONE]\n\n');
};
const refuse = (status, message) => (res) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify({ error: { code: status, message } }));
};
/** Ne donne que des signes de vie, jamais de texte. */
const silent = (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  const timer = setInterval(() => res.write(': OPENROUTER PROCESSING\n\n'), 200);
  res.on('close', () => clearInterval(timer));
};
const stalls = (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  chunk(res, { choices: [{ delta: { content: '{"message"' } }] });
};
const breaks = (res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  chunk(res, { choices: [{ delta: { content: '{"mess' } }] });
  chunk(res, { error: { code: 502, message: 'Provider disconnected' }, choices: [{ finish_reason: 'error' }] });
  res.end();
};

const note = {
  message: 'La note est prête.',
  files: [{ format: 'docx' }, { format: 'pdf' }],
  accent: '0B6E4F',
  document: [{ type: 'heading', level: 1, text: 'Note' }, { type: 'paragraph', text: 'Client **Koné**.' }],
};

before(async () => {
  uploadDir = await mkdtemp(join(tmpdir(), 'askpilot-'));
  db = await mysql.createConnection({ host, port: Number(port), user, password });
  await db.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db.query(`CREATE DATABASE ${DB} CHARACTER SET utf8mb4`);
  openrouter = createServer(async (req, res) => {
    const chunks = [];
    for await (const part of req) chunks.push(part);
    const body = JSON.parse(Buffer.concat(chunks));
    calls.push({ ...body, auth: req.headers.authorization });
    behave[body.model](res);
  }).listen(3996, '127.0.0.1');
  server = spawn(process.execPath, ['dist/main.js'], {
    env: {
      ...process.env, PORT: '3997', DB_NAME: DB, DB_SYNCHRONIZE: 'true', UPLOAD_DIR: uploadDir,
      AI_PROVIDER: 'openrouter', OPENROUTER_API_KEY: 'test', OPENROUTER_BASE_URL: 'http://127.0.0.1:3996',
      OPENROUTER_MODELS: 'a:free, b:free,c:free', OPENROUTER_PRIVATE: 'true', AI_SWITCH_AFTER_SECONDS: '1',
      MAX_DOCUMENTS_PER_DAY: '50', MAX_REQUESTS_PER_MINUTE: '100',
    },
    stdio: ['ignore', process.env.DEBUG ? 'inherit' : 'ignore', 'inherit'],
  });
  for (let i = 0; ; i++) {
    if (await fetch(`${API}/auth/me`).catch(() => null)) break;
    if (i === 150) throw new Error("Le serveur n'a pas démarré");
    await new Promise((r) => setTimeout(r, 200));
  }
  const res = await post('/auth/register', {
    lastName: 'Traoré', firstName: 'Awa', phone: '+2250700000001', email: 'awa@test.ci', password: 'motdepasse',
  });
  cookie = res.headers.get('set-cookie').split(';')[0];
});

after(async () => {
  server?.kill();
  openrouter?.closeAllConnections();
  openrouter?.close();
  await db?.query(`DROP DATABASE IF EXISTS ${DB}`);
  await db?.end();
  await rm(uploadDir, { recursive: true, force: true });
});

const post = (path, body) =>
  fetch(`${API}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify(body),
  });

async function submit(formats, files = []) {
  calls = [];
  const form = new FormData();
  form.set('title', 'Note client');
  form.set('instructions', 'Une note pour Koné');
  form.set('formats', formats);
  for (const [field, name, bytes] of files) form.append(field, new Blob([bytes]), name);
  const res = await fetch(`${API}/documents`, { method: 'POST', headers: { cookie }, body: form });
  assert.equal(res.status, 201, await res.clone().text());
  return finished((await res.json()).id);
}
async function say(id, content, addedFormats) {
  calls = [];
  assert.equal((await post(`/documents/${id}/messages`, { content, addedFormats })).status, 201);
  return finished(id);
}
async function finished(id) {
  for (let i = 0; i < 100; i++) {
    const doc = await (await fetch(`${API}/documents/${id}`, { headers: { cookie } })).json();
    if (['completed', 'failed'].includes(doc.status)) return doc;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Toujours en cours');
}
const outputs = (doc) => doc.files.filter((f) => f.kind === 'output');
const names = (doc) => outputs(doc).map((f) => f.name).sort();
async function bytes(doc, extension) {
  const { id } = outputs(doc).find((f) => f.name.endsWith(extension));
  const res = await fetch(`${API}/files/${id}`, { headers: { cookie } });
  assert.equal(res.status, 200);
  return Buffer.from(await res.arrayBuffer());
}
const used = () => calls.map((call) => call.model[0]).join('');

test('le premier modèle répond : fichiers fabriqués, un seul appel', async () => {
  behave = { 'a:free': answer(note) };
  const doc = await submit('docx,pdf');
  assert.equal(doc.status, 'completed', doc.error);
  assert.deepEqual(names(doc), ['Note client.docx', 'Note client.pdf']);
  assert.equal(used(), 'a');
  assert.equal(calls[0].auth, 'Bearer test');
  assert.equal(calls[0].provider.data_collection, 'deny');
  assert.equal((await bytes(doc, '.pdf')).subarray(0, 5).toString(), '%PDF-');
  assert.match((await OfficeDocument.open(await bytes(doc, '.docx'), 'docx')).describe(), /Client Koné\./);
  assert.ok(!('draft' in doc));
});

test('modèle lent, bloqué, saturé, coupé ou invalide : le suivant prend le relais', async () => {
  const cases = [
    [silent, stalls],
    [refuse(429, 'Rate limit exceeded'), refuse(503, 'No provider')],
    [breaks, answer('Voici votre note !')],
    [answer(note, 'length'), answer({ message: 'Fait', files: [{ format: 'docx' }] })],
  ];
  for (const [first, second] of cases) {
    behave = { 'a:free': first, 'b:free': second, 'c:free': answer(note) };
    const doc = await submit('docx');
    assert.equal(doc.status, 'completed', doc.error);
    assert.equal(used(), 'abc');
    assert.deepEqual(names(doc), ['Note client.docx']);
  }
});

test('échecs expliqués : tout est saturé, quota du jour, clé refusée', async () => {
  const busy = refuse(429, 'Rate limit exceeded');
  behave = { 'a:free': busy, 'b:free': busy, 'c:free': busy };
  assert.match((await submit('docx')).error, /saturés/);
  assert.equal(used(), 'abc');
  behave = { 'a:free': refuse(429, 'Rate limit exceeded: free-models-per-day') };
  assert.match((await submit('docx')).error, /limite quotidienne/);
  assert.equal(used(), 'a');
  behave = { 'a:free': refuse(401, 'No auth credentials found') };
  assert.match((await submit('docx')).error, /clé/);
  assert.equal(used(), 'a');
});

test('modèle Word fourni : modifié sur place, puis amélioré', async () => {
  const template = await render('docx', 'Modèle', {
    accent: '0B6E4F',
    document: [{ type: 'heading', level: 1, text: 'Facture' }, { type: 'paragraph', text: 'Client : Exemple' }],
  }, new Map());
  behave = {
    'a:free': answer({ message: 'x', files: [{ format: 'docx', from: 'F1', edits: [{ action: 'replace', id: 'p99', text: '?' }] }] }),
    'b:free': answer({ message: 'Prête.', files: [{ format: 'docx', from: 'F1', edits: [{ action: 'replace', id: 'p2', text: 'Client : Koné' }] }] }),
  };
  let doc = await submit('docx', [['template', 'modele.docx', template], ['sources', 'infos.csv', 'client;Koné']]);
  assert.equal(doc.status, 'completed', doc.error);
  assert.equal(used(), 'ab');
  const prompt = calls[0].messages[1].content;
  assert.match(prompt, /role="MODÈLE">\n# Document\np1[^\n]*Facture/);
  assert.match(prompt, /client;Koné/);
  const lines = async () => (await OfficeDocument.open(await bytes(doc, '.docx'), 'docx')).describe();
  assert.match(await lines(), /Facture[^]*Client : Koné/);

  behave['a:free'] = (res) => {
    const id = calls[0].messages[1].content.match(/<fichier id="(F\d+)"[^>]*role="VERSION ACTUELLE"/)[1];
    answer({ message: 'Titre changé.', files: [{ format: 'docx', from: id, edits: [{ action: 'replace', id: 'p1', text: 'Avoir' }] }] })(res);
  };
  doc = await say(doc.id, 'Change le titre');
  assert.equal(doc.messages.at(-1).content, 'Titre changé.');
  assert.match(await lines(), /Avoir[^]*Client : Koné/);
});

test('conversation : fichier joint à un message, transmis à l\'IA et rattaché au message', async () => {
  behave = { 'a:free': answer({ ...note, files: [{ format: 'pdf' }] }) };
  let doc = await submit('pdf', [['sources', 'ancien.csv', 'ancien;1']]);
  const attach = (content, count = 1) => {
    const form = new FormData();
    if (content) form.set('content', content);
    for (let i = 0; i < count; i++) form.append('sources', new Blob(['tarif;4500']), 'été tarifs.csv');
    return fetch(`${API}/documents/${doc.id}/messages`, { method: 'POST', headers: { cookie }, body: form });
  };
  const onDisk = (await readdir(uploadDir)).length;
  assert.equal((await attach('')).status, 400);
  assert.equal((await attach('Trop', 11)).status, 400);
  assert.equal((await readdir(uploadDir)).length, onDisk);

  calls = [];
  behave = { 'a:free': answer({ message: 'Tarifs ajoutés.', files: [] }) };
  assert.equal((await attach('Ajoute ces tarifs')).status, 201);
  doc = await finished(doc.id);
  const prompt = calls[0].messages[1].content;
  assert.match(prompt, /nom="été tarifs.csv" role="données" joint="dernier message">\ntarif;4500/);
  assert.match(prompt, /nom="ancien.csv" role="données">/);
  assert.match(prompt, /<amelioration>\nAjoute ces tarifs\n\(Fichiers joints à ce message : « été tarifs.csv »\)/);
  const file = doc.files.find((f) => f.name === 'été tarifs.csv');
  assert.equal(file.messageId, doc.messages[0].id);
  assert.equal(doc.messages[0].content, 'Ajoute ces tarifs');
  assert.equal(doc.files.find((f) => f.name === 'ancien.csv').messageId, null);

  // Au message suivant, le fichier reste disponible mais n'est plus « nouveau ».
  doc = await say(doc.id, 'Merci');
  assert.match(calls[0].messages[1].content, /nom="été tarifs.csv" role="données">/);
});

test('PowerPoint : aucune partie déclarée sans exister', async () => {
  const file = await render('pptx', 'Bilan', { accent: '0B6E4F', slides: ['Un', 'Deux', 'Trois'].map((title) => ({ title, bullets: [] })) }, new Map());
  const zip = await JSZip.loadAsync(file);
  const types = await zip.file('[Content_Types].xml').async('text');
  const parts = [...types.matchAll(/PartName="\/([^"]+)"/g)].map((match) => match[1]);
  assert.ok(parts.includes('ppt/slides/slide3.xml'));
  assert.deepEqual(parts.filter((part) => !zip.file(part)), []);
});

test('conversation : question sans fichier, format ajouté à partir du contenu rédigé', async () => {
  behave = { 'a:free': answer({ ...note, files: [{ format: 'pdf' }] }) };
  let doc = await submit('pdf');
  behave = { 'a:free': answer({ message: 'Oui.', files: [] }) };
  doc = await say(doc.id, 'Est-ce complet ?');
  assert.equal(doc.messages.at(-1).content, 'Oui.');
  behave = { 'a:free': answer({ ...note, files: [{ format: 'html' }, { format: 'pdf' }] }) };
  const [pdf] = outputs(doc);
  doc = await say(doc.id, 'Ajoute une page web', ['html']);
  assert.match(calls[0].messages[1].content, /<contenu_actuel>[^]*Koné/);
  assert.deepEqual(names(doc), ['Note client.html', 'Note client.pdf']);
  assert.ok(outputs(doc).some((f) => f.id === pdf.id));
});
