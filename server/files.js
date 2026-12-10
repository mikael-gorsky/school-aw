// Course files for each group (decision of 9 December 2026): the teacher
// uploads a file, or gives a link to a file kept elsewhere such as pCloud, for
// one or several groups. Students of those groups see the name, a description
// of at most 200 characters and a Download button, and the site records who
// downloaded each file. Uploaded files live in DATA_DIR/files, never in the
// repository.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { all, get, run, now } from './db.js';
import { config } from './config.js';
import { describe } from './describe.js';

export const MAX_BYTES = 100 * 1024 * 1024; // what the site's network accepts in one request
export { DESC_MAX } from './describe.js';
import { DESC_MAX } from './describe.js';
const dir = () => path.join(config.dataDir, 'files');

export const fileById = id => get('SELECT * FROM files WHERE id = ?', id);
export const groupsOf = fileId => all('SELECT group_id FROM file_groups WHERE file_id = ?', fileId).map(r => r.group_id);

// Students see only published files (decision of 10 December 2026).
export function filesOfGroup(groupId) {
  return all('SELECT f.* FROM files f JOIN file_groups fg ON fg.file_id = f.id WHERE fg.group_id = ? AND f.published = 1 ORDER BY f.created_at DESC', groupId);
}
export function allFiles() {
  return all('SELECT * FROM files WHERE published = 1 ORDER BY created_at DESC').map(f => ({ ...f, groups: groupsOf(f.id) }));
}

// Uploads that wait for the teacher to publish them, oldest first, as they
// were chosen. A description still "writing" after 5 minutes was lost, for
// example in a restart of the site, and counts as failed.
const STALE_MS = 5 * 60e3;
export function descState(f) {
  if (f.desc_state === 'writing' && Date.now() - new Date(f.desc_at || f.created_at).getTime() > STALE_MS) return 'failed';
  return f.desc_state || 'done';
}
export function drafts() {
  return all('SELECT * FROM files WHERE published = 0 ORDER BY id').map(f => ({ ...f, groups: groupsOf(f.id), state: descState(f) }));
}

// Publishes drafts with the name and description the teacher left in the form.
export function publish(ids, form) {
  let n = 0;
  for (const id of ids) {
    const f = fileById(id);
    if (!f || f.published) continue;
    const name = cleanName(form[`name_${id}`]) || f.name;
    run('UPDATE files SET published = 1, name = ?, description = ?, created_at = ? WHERE id = ?', name, cleanDesc(form[`description_${id}`]), now(), id);
    n++;
  }
  return n;
}

const READABLE = new Set(['.pptx', '.docx', '.pdf']);
// Writes the description in the background; the teacher's page asks for it
// until it is there. It never replaces a description already given.
export function describeLater(id) {
  const f = fileById(id);
  if (!f || !f.stored) return Promise.resolve();
  if (!READABLE.has(path.extname(f.stored))) { run("UPDATE files SET desc_state = 'failed' WHERE id = ?", id); return Promise.resolve(); }
  run("UPDATE files SET desc_state = 'writing', desc_at = ? WHERE id = ?", now(), id);
  return describe(path.join(dir(), f.stored), f.name)
    .catch(() => null)
    .then(text => {
      const cur = fileById(id);
      if (!cur) return;
      if (text && !cur.published && !cur.description) run("UPDATE files SET description = ?, desc_state = 'done' WHERE id = ?", text, id);
      else run('UPDATE files SET desc_state = ? WHERE id = ?', text ? 'done' : 'failed', id);
    });
}

// Cleans the name a person gave; the stored file gets a random name.
const cleanName = s => String(s || '').replace(/[\\/\0\r\n"]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 160);
const cleanDesc = s => String(s || '').replace(/\s+/g, ' ').trim().slice(0, DESC_MAX);

function checkCommon(name, groups) {
  if (!name) return 'Give the file a name.';
  if (!groups.length) return 'Choose at least 1 group.';
  return null;
}

function attach(fileId, groups) {
  for (const g of groups) run('INSERT OR IGNORE INTO file_groups(file_id, group_id) VALUES(?, ?)', fileId, g);
}

// A link to a file kept elsewhere: only https addresses.
export function addLink({ name, description, url, groups }) {
  name = cleanName(name); const d = cleanDesc(description); url = String(url || '').trim();
  const err = checkCommon(name, groups);
  if (err) return { error: err };
  let u; try { u = new URL(url); } catch { return { error: 'Give the full https address of the file.' }; }
  if (u.protocol !== 'https:') return { error: 'Give the full https address of the file.' };
  const r = run("INSERT INTO files(kind, name, description, url, created_at) VALUES('link', ?, ?, ?, ?)", name, d, u.href, now());
  attach(Number(r.lastInsertRowid), groups);
  return { ok: true };
}

// An upload: the body of the request is the file itself, streamed to disk,
// so a large presentation never sits in memory. It is saved as a draft that
// students do not see, named after the file (decision of 10 December 2026).
export function saveUpload(req, { name, description, groups, type, filename }) {
  name = cleanName(name) || cleanName(path.basename(String(filename || ''), path.extname(String(filename || '')))); const d = cleanDesc(description);
  const err = checkCommon(name, groups);
  if (err) { req.resume(); return Promise.resolve({ error: err }); }
  const declared = Number(req.headers['content-length'] || 0);
  if (declared > MAX_BYTES) { req.resume(); return Promise.resolve({ error: 'The file is larger than 100 MB. Put it in pCloud and add a link instead.' }); }
  fs.mkdirSync(dir(), { recursive: true });
  // The stored name is random; only the extension of the original is kept,
  // so the download opens in the right program.
  const ext = (path.extname(String(filename || '')).toLowerCase().match(/^\.[a-z0-9]{1,6}$/) || [''])[0];
  const stored = crypto.randomBytes(16).toString('hex') + ext;
  const target = path.join(dir(), stored);
  return new Promise(resolve => {
    let size = 0, failed = false;
    const out = fs.createWriteStream(target, { flags: 'wx' });
    const fail = msg => { if (failed) return; failed = true; out.destroy(); fs.rmSync(target, { force: true }); req.resume(); resolve({ error: msg }); };
    req.on('data', c => { size += c.length; if (size > MAX_BYTES) fail('The file is larger than 100 MB. Put it in pCloud and add a link instead.'); });
    req.on('error', () => fail('The upload was interrupted. Please try again.'));
    out.on('error', () => fail('The file could not be saved.'));
    req.pipe(out);
    out.on('finish', () => {
      if (failed) return;
      if (!size) { fs.rmSync(target, { force: true }); return resolve({ error: 'The file is empty.' }); }
      const r = run("INSERT INTO files(kind, name, description, stored, size, type, created_at, published) VALUES('file', ?, ?, ?, ?, ?, ?, 0)", name, d, stored, size, String(type || 'application/octet-stream').slice(0, 100), now());
      const id = Number(r.lastInsertRowid);
      attach(id, groups);
      const writing = d ? Promise.resolve() : describeLater(id);
      resolve({ ok: true, id, writing });
    });
  });
}

export function removeFile(id) {
  const f = fileById(id);
  if (!f) return false;
  if (f.stored) fs.rmSync(path.join(dir(), f.stored), { force: true });
  run('DELETE FROM files WHERE id = ?', id);
  return true;
}

// A student may download a file of their own group; each download is recorded.
export function openForStudent(user, id) {
  const f = fileById(id);
  if (!f || !f.published || !user.group_id || !get('SELECT 1 FROM file_groups WHERE file_id = ? AND group_id = ?', id, user.group_id)) return null;
  run('INSERT INTO downloads(file_id, user_id, at) VALUES(?, ?, ?)', id, user.id, now());
  return f;
}
export const storedPath = f => path.join(dir(), f.stored);
// The name a download gets: the name the teacher gave, with the extension of
// the original file.
export function downloadName(f) {
  const ext = path.extname(f.stored || '');
  return ext && !f.name.toLowerCase().endsWith(ext) ? f.name + ext : f.name;
}

// Who downloaded a file, per group: the students of the group with the time of
// their first and last download and how many times.
export function downloadsOf(fileId, groupId) {
  return all(`SELECT u.id, u.email, u.first_name, u.last_name, MIN(d.at) AS first, MAX(d.at) AS last, COUNT(d.at) AS n
              FROM users u LEFT JOIN downloads d ON d.user_id = u.id AND d.file_id = ?
              WHERE u.group_id = ? AND u.role = 'student' GROUP BY u.id ORDER BY u.email`, fileId, groupId);
}
export const myDownloads = userId => all('SELECT f.name, d.at FROM downloads d JOIN files f ON f.id = d.file_id WHERE d.user_id = ? ORDER BY d.at', userId);

export const sizeText = n => (n == null ? '' : n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
