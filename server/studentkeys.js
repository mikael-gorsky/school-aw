// Personal OpenRouter API keys for students (owner, 23 December 2026). Only the
// teacher's page uses this file. The rules it keeps:
// - A student has at most 1 row here, written before OpenRouter is asked, so no
//   repeated or interrupted request can make a second key. When the answer is
//   lost, the row is "unclear" and nothing is created until the teacher clears it.
// - OpenRouter returns a key once. It is saved at once, encrypted, and it leaves
//   the database only inside the email to its own student. No page, log line or
//   error message contains a key.
// - The key's name on OpenRouter is neutral, such as plaksha-567, without the
//   student's name or address.
import crypto from 'node:crypto';
import { config } from './config.js';
import { all, get, run, now, log } from './db.js';
import { sendMail } from './mail.js';
import { programme } from './content.js';

export const LIMIT = 5, TEST_LIMIT = 1; // dollars in total; the limit never renews
export const SUBJECT = 'Your OpenRouter API key for the Tribunal';
export const emailText = (key, limit = LIMIT) => `Dear student,

Here is your personal OpenRouter API key for your work on the Tribunal. You can spend up to $${limit} with it in total, and the limit does not renew.

Please do not share the key, and never put it in a public repository.

Your key: ${key}

Best regards,
Mikael Gorsky`;

// Only for a program that says so in its programme.json: Plaksha's (owner,
// 23 December 2026). Students of other programs get no keys.
export const givesKeys = g => Boolean(g && !g.is_demo && (programme(g.programme) || {}).studentKeys);

export const keysReady = () => Boolean(config.openrouterManagementKey && config.sessionSecretIsSet);

// ---------- encryption ----------
// The encryption key comes from SESSION_SECRET, which is not in the database or
// its backups. The row's name and address are bound to the text, so a key moved
// to another student's row cannot be decrypted there.
const secret = () => Buffer.from(crypto.hkdfSync('sha256', config.sessionSecret, 'saw', 'student openrouter keys', 32));
const bound = r => Buffer.from(`${r.name}|${r.email}`);
function seal(row, key) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secret(), iv);
  c.setAAD(bound(row));
  const body = Buffer.concat([c.update(key, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString('base64');
}
function unseal(row) {
  const b = Buffer.from(row.key_enc, 'base64');
  const d = crypto.createDecipheriv('aes-256-gcm', secret(), b.subarray(0, 12));
  d.setAAD(bound(row));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

// ---------- OpenRouter ----------
// Only the status of a failed answer is kept: a body could hold a key.
async function call(method, path, body) {
  const r = await fetch(config.openrouterKeysApi + path, {
    method, redirect: 'error', signal: AbortSignal.timeout(20000),
    headers: { authorization: `Bearer ${config.openrouterManagementKey}`, 'content-type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!r.ok) throw Object.assign(new Error(`OpenRouter answered ${r.status}`), { status: r.status });
  try { return await r.json(); } catch { throw new Error('OpenRouter sent an answer the site could not read'); }
}
async function listKeys() {
  const out = [], seen = new Set();
  for (let page = 0; page < 100; page++) {
    const { data } = await call('GET', `?include_disabled=true&offset=${out.length}`);
    if (!Array.isArray(data)) throw new Error('OpenRouter sent an answer the site could not read');
    const fresh = data.filter(k => !seen.has(k.hash));
    if (!fresh.length) return out;
    for (const k of fresh) { seen.add(k.hash); out.push(k); }
  }
  throw new Error('OpenRouter has too many keys to list');
}
const plain = e => (e.status || /^OpenRouter /.test(e.message) ? e.message : 'OpenRouter could not be reached');

// ---------- one job at a time ----------
let job = null;
export const jobRunning = () => job;
export let lastJob = Promise.resolve(); // the tests wait for it
async function only(name, fn) {
  if (job) return { error: 'Another job on the keys is still running. Wait for it to finish.' };
  job = name;
  const p = (async () => { try { return await fn(); } catch (e) { return { error: `${plain(e)}. Nothing more was done.` }; } finally { job = null; } })();
  lastJob = p;
  return p;
}
// A row still "creating" or "sending" while no job runs was cut off by a restart.
function settle() {
  if (job) return;
  run("UPDATE student_keys SET state = 'unclear', note = 'The site stopped before OpenRouter answered' WHERE state = 'creating'");
  run("UPDATE student_keys SET mail = 'failed' WHERE mail = 'sending'");
}

// ---------- what the page shows ----------
// Only students who asked for a key or have one: the page is about keys, not
// about the whole group (owner, 23 December 2026).
export function overview(group) {
  settle();
  return all(`SELECT u.id AS user_id, u.email AS address, u.first_name, u.last_name, k.id, k.name, k.email, k.state, k.note, k.limit_usd, k.mail, k.mailed_at, k.disabled_at, k.usage, k.usage_at, q.at AS asked_at
    FROM users u LEFT JOIN student_keys k ON k.user_id = u.id LEFT JOIN key_requests q ON q.user_id = u.id
    WHERE u.group_id = ? AND u.role = 'student' AND (q.at IS NOT NULL OR k.id IS NOT NULL) ORDER BY u.first_name COLLATE NOCASE, u.email`, group.id);
}
export const testKey = () => { settle(); return get('SELECT id, name, email, state, note, limit_usd, mail, mailed_at, disabled_at, usage FROM student_keys WHERE user_id IS NULL ORDER BY id DESC LIMIT 1'); };
// Keys for a group wait until a test key has reached the teacher by email.
export const tested = () => Boolean(get("SELECT 1 FROM student_keys WHERE user_id IS NULL AND mail = 'sent'"));
const nameFor = (group, userId) => `${group.programme.replace(/^ase-/, '')}-${userId}`;

// The chosen students of this group who may get a key now: no key yet, or a
// request that OpenRouter clearly refused.
export function eligible(group, ids) {
  const want = new Set(ids.map(Number));
  return overview(group).filter(r => want.has(r.user_id) && (!r.state || r.state === 'failed'));
}

// ---------- creating ----------
async function createOne(row, taken) {
  if (taken.has(row.name)) {
    run("UPDATE student_keys SET state = 'unclear', note = 'A key with this name is already on OpenRouter' WHERE id = ?", row.id);
    return 'unclear';
  }
  let r;
  try { r = await call('POST', '', { name: row.name, limit: row.limit_usd }); }
  catch (e) {
    // 4xx means that no key was made. After anything else one may exist.
    const refused = e.status >= 400 && e.status < 500 && e.status !== 408;
    run('UPDATE student_keys SET state = ?, note = ? WHERE id = ?', refused ? 'failed' : 'unclear', plain(e), row.id);
    if (refused) throw e;
    return 'unclear';
  }
  if (typeof r.key !== 'string' || !r.key || !r.data || !r.data.hash) {
    run("UPDATE student_keys SET state = 'unclear', note = 'OpenRouter sent no key' WHERE id = ?", row.id);
    return 'unclear';
  }
  run("UPDATE student_keys SET state = 'created', note = NULL, hash = ?, key_enc = ?, created_at = ? WHERE id = ?", r.data.hash, seal(row, r.key), now(), row.id);
  // The limit is what keeps the cost down, so it is checked, not assumed.
  if (r.data.limit !== row.limit_usd || r.data.limit_reset) {
    await disableRow({ ...row, hash: r.data.hash });
    run("UPDATE student_keys SET note = 'OpenRouter did not set the right limit, so the key is disabled' WHERE id = ?", row.id);
  }
  return 'created';
}

export function createFor(group, ids) {
  return only('creating keys', async () => {
    if (!givesKeys(group)) return { error: 'This group gets no keys.' };
    if (!keysReady()) return { error: 'The management key is not set.' };
    if (!tested()) return { error: 'Send yourself a test key first.' };
    const taken = new Set((await listKeys()).map(k => k.name));
    const n = { created: 0, unclear: 0 };
    let error;
    for (const s of ids) {
      const u = mayGetKey(group, s);
      if (!u) continue;
      run(`INSERT INTO student_keys(user_id, name, email, limit_usd, state) VALUES(?, ?, ?, ?, 'creating')
        ON CONFLICT(user_id) DO UPDATE SET email = excluded.email, state = 'creating', note = NULL WHERE student_keys.state = 'failed'`, u.id, nameFor(group, u.id), u.email, LIMIT);
      const row = get("SELECT * FROM student_keys WHERE user_id = ? AND state = 'creating'", u.id);
      if (!row) continue;
      // A refusal, such as a wrong management key or no credit, meets every
      // student alike, so the rest wait.
      try { n[await createOne(row, taken)]++; } catch (e) { error = `${plain(e)}. The remaining keys were not created.`; break; }
    }
    log('steward', `created ${n.created} student API keys, ${n.unclear} unclear`);
    return { ...n, error };
  });
}
const mayGetKey = (group, id) => get(`SELECT u.id, u.email FROM users u JOIN key_requests q ON q.user_id = u.id LEFT JOIN student_keys k ON k.user_id = u.id
  WHERE u.id = ? AND u.group_id = ? AND u.role = 'student' AND (k.id IS NULL OR k.state = 'failed')`, Number(id), group.id);

export function createTest(email) {
  return only('creating the test key', async () => {
    if (!keysReady()) return { error: 'The management key is not set.' };
    const old = latestTest();
    if (old && !old.disabled_at && old.state !== 'failed') return { error: 'There is already a test key. Disable it before you make another.' };
    const taken = new Set((await listKeys()).map(k => k.name));
    const id = Number(run("INSERT INTO student_keys(name, email, limit_usd, state) VALUES('pending', ?, ?, 'creating')", email, TEST_LIMIT).lastInsertRowid);
    run('UPDATE student_keys SET name = ? WHERE id = ?', `test-${id}`, id);
    const what = await createOne(get('SELECT * FROM student_keys WHERE id = ?', id), taken);
    return what === 'created' ? { sent: await mailRow(id) } : { error: 'It is unclear whether the test key was created.' };
  });
}
const latestTest = () => get('SELECT * FROM student_keys WHERE user_id IS NULL ORDER BY id DESC LIMIT 1');

// ---------- email ----------
export const mailable = (group, ids = null) => overview(group).filter(r => r.state === 'created' && !r.disabled_at && r.mail !== 'sent' && (!ids || ids.map(Number).includes(r.user_id)));

// One email to one address. The address is the one the key was made for, and the
// decryption fails when the key belongs to another row.
async function mailRow(id) {
  const row = get('SELECT * FROM student_keys WHERE id = ?', id);
  if (!row || row.state !== 'created' || row.disabled_at || row.mail === 'sent') return false;
  if (row.user_id && (get('SELECT email FROM users WHERE id = ?', row.user_id) || {}).email !== row.email) {
    run("UPDATE student_keys SET mail = 'failed', note = 'The address of the student changed after the key was created' WHERE id = ?", id);
    return false;
  }
  let text;
  try { text = emailText(unseal(row), row.limit_usd); }
  catch { run("UPDATE student_keys SET mail = 'failed', note = 'The stored key does not match this address' WHERE id = ?", id); return false; }
  run("UPDATE student_keys SET mail = 'sending' WHERE id = ?", id);
  const ok = await sendMail({ to: row.email, subject: SUBJECT, text });
  run('UPDATE student_keys SET mail = ?, mailed_at = ? WHERE id = ?', ok ? 'sent' : 'failed', ok ? now() : null, id);
  return ok;
}
export function sendTo(group, ids) {
  return only('sending the emails', async () => {
    const failed = []; let sent = 0;
    for (const r of mailable(group, ids)) (await mailRow(r.id)) ? sent++ : failed.push(r.email);
    log('steward', `sent ${sent} student API keys by email, ${failed.length} failed`);
    return { sent, failed };
  });
}

// ---------- spending, disabling, clearing ----------
export function refreshUsage() {
  return only('reading the spending', async () => {
    const byHash = new Map((await listKeys()).map(k => [k.hash, k]));
    for (const r of all('SELECT id, hash FROM student_keys WHERE hash IS NOT NULL')) {
      const k = byHash.get(r.hash);
      if (k) run('UPDATE student_keys SET usage = ?, usage_at = ? WHERE id = ?', Number(k.usage) || 0, now(), r.id);
    }
    return {};
  });
}
async function disableRow(r) {
  await call('PATCH', `/${encodeURIComponent(r.hash)}`, { disabled: true });
  run('UPDATE student_keys SET disabled_at = ? WHERE id = ?', now(), r.id);
}
// One key, or every key of the group; a failure does not stop the others.
export function disable(group, id = null) {
  return only('disabling keys', async () => {
    const rows = all(`SELECT k.* FROM student_keys k LEFT JOIN users u ON u.id = k.user_id WHERE k.hash IS NOT NULL AND k.disabled_at IS NULL AND ${id ? 'k.id = ?' : 'u.group_id = ?'}`, id || group.id);
    let done = 0; const failed = [];
    for (const r of rows) { try { await disableRow(r); done++; } catch { failed.push(r.email); } }
    log('steward', `disabled ${done} student API keys, ${failed.length} failed`);
    return { done, failed };
  });
}
// An unclear key: the key that may exist on OpenRouter is disabled there and
// renamed, because its text is lost, and then the student may get a new one.
export function clearUnclear(id) {
  return only('clearing an unclear key', async () => {
    const r = get("SELECT * FROM student_keys WHERE id = ? AND state = 'unclear'", id);
    if (!r) return { error: 'This key is not unclear any more.' };
    const lost = (await listKeys()).filter(k => k.name === r.name);
    for (const k of lost) await call('PATCH', `/${encodeURIComponent(k.hash)}`, { disabled: true, name: `${r.name}-lost-${k.hash.slice(0, 6)}` });
    run("UPDATE student_keys SET state = 'failed', note = ? WHERE id = ?", lost.length ? 'The lost key is disabled' : 'No key was created', id);
    return { lost: lost.length };
  });
}
