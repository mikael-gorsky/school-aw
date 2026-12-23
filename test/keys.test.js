// Personal OpenRouter keys for students (owner, 23 December 2026), against a
// simulated OpenRouter server that answers like the real keys API.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

const router = { keys: [], posts: [], next: [], page: 3 };
let made = 0;
const fake = http.createServer(async (req, res) => {
  let text = ''; for await (const c of req) text += c;
  const body = text ? JSON.parse(text) : null, u = new URL(req.url, 'http://x');
  const say = (code, o) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (req.headers.authorization !== 'Bearer management-secret') return say(401, {});
  if (req.method === 'GET') return say(200, { data: router.keys.slice(Number(u.searchParams.get('offset')), Number(u.searchParams.get('offset')) + router.page).map(({ secret, ...k }) => k) });
  if (req.method === 'PATCH') { const k = router.keys.find(x => x.hash === u.pathname.split('/').pop()); Object.assign(k, body); return say(200, { data: k }); }
  router.posts.push(body);
  const how = router.next.shift();
  if (how === 402) return say(402, { error: 'sk-or-v1-leak' });
  const k = { hash: `hash${++made}`, name: body.name, limit: how === 'nolimit' ? null : body.limit, limit_reset: null, usage: 0, disabled: false, secret: `sk-or-v1-secret-${made}` };
  router.keys.push(k);
  if (how === 'cut') return req.socket.destroy(); // made, but the answer is lost
  say(201, { key: k.secret, data: k });
});
await new Promise(r => fake.listen(0, '127.0.0.1', r));
process.env.OPENROUTER_KEYS_API = `http://127.0.0.1:${fake.address().port}/keys`;
process.env.OPENROUTER_MANAGEMENT_KEY = 'management-secret';

const { req, signInDev, db, stop } = await import('./helpers.js');
const mail = await import('../server/mail.js');
const K = await import('../server/studentkeys.js');
mail.useTestTransport();
after(async () => { fake.closeAllConnections(); fake.close(); await stop(); });
const logged = [];
for (const f of ['log', 'warn', 'error']) { const real = console[f]; console[f] = (...a) => { logged.push(a.join(' ')); real(...a); }; }

const teacher = await signInDev('teacher@example.com');
const names = ['k.one@gmail.com', 'k.two@gmail.com', 'k.three@gmail.com', 'k.four@gmail.com', 'k.five@gmail.com'];
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: names.join('\n'), institution: 'Test', code: 'k-1', programme: 'ase-plaksha' } });
const student = {};
for (const e of names) { student[e] = await signInDev(e); }
const uid = e => db.get('SELECT id FROM users WHERE email = ?', e).id;
const g = db.get("SELECT id FROM groups WHERE code = 'k-1'").id;
const row = e => db.get('SELECT * FROM student_keys WHERE user_id = ?', uid(e));
const post = (p, form = {}) => {
  const f = new URLSearchParams({ group: g });
  for (const [k, v] of Object.entries(form)) for (const x of [].concat(v)) f.append(k, x);
  return req('POST', `/teacher/keys/${p}`, { jar: teacher.jar, form: f });
};
const page = async () => (await req('GET', `/teacher/keys?group=${g}`, { jar: teacher.jar })).text;
const postsFor = e => router.posts.filter(p => p.name === `plaksha-${uid(e)}`).length;

test('students and visitors cannot open or use the page', async () => {
  assert.equal((await req('GET', '/teacher/keys', { jar: student[names[0]].jar })).status, 403);
  assert.equal((await req('POST', '/teacher/keys/create', { jar: student[names[0]].jar, form: { student: '1' } })).status, 403);
  assert.equal((await req('GET', '/teacher/keys')).location, '/signin');
  assert.equal(router.posts.length, 0);
});

test('no key for a student before a test key has reached the teacher', async () => {
  await post('create', { student: uid(names[0]) });
  assert.equal(router.posts.length, 0);
  await post('test');
  assert.deepEqual(router.posts, [{ name: router.posts[0].name, limit: 1 }]);
  assert.equal(mail.sent.length, 1);
  assert.equal(mail.sent[0].to, 'teacher@example.com');
  assert.match(mail.sent[0].text, /up to \$1 with it in total/);
  await post('test');
  assert.equal(router.posts.length, 1, 'a second click makes no second test key');
});

test('the page lists only those who asked, already chosen, and shows the number and total before anything is created', async () => {
  const ask = e => db.run('INSERT INTO key_requests(user_id, at) VALUES(?, ?)', uid(e), db.now());
  ask(names[0]);
  const p = await page();
  assert.match(p, new RegExp(`value="${uid(names[0])}" form="mk" checked`));
  assert.ok(!p.includes(names[1]), 'a student who did not ask is not on the page');
  await post('create', { student: uid(names[1]) });
  assert.equal(router.posts.length, 1, 'and gets no key');
  names.slice(1).forEach(ask);
  const r = await post('confirm', { what: 'create', student: [uid(names[0]), uid(names[1])] });
  assert.match(r.text, /2 keys with a limit of \$5 each, \$10 in total/);
  assert.equal(router.posts.length, 1);
});

test('each student gets 1 key with a $5 limit that never renews, however often the form is sent', async () => {
  const chosen = { student: [uid(names[0]), uid(names[1])] };
  await Promise.all([post('create', chosen), post('create', chosen)]);
  await K.lastJob;
  await post('create', chosen);
  for (const e of names.slice(0, 2)) {
    assert.equal(postsFor(e), 1);
    assert.equal(row(e).state, 'created');
  }
  const b = router.posts.at(-1);
  assert.deepEqual(Object.keys(b), ['name', 'limit']);
  assert.equal(b.limit, 5);
  assert.doesNotMatch(JSON.stringify(router.posts), /@|gmail/, 'OpenRouter gets no address');
  assert.equal(mail.sent.length, 1, 'nothing is sent before the teacher approves');
});

test('a lost answer never leads to a second key until the lost one is disabled', async () => {
  const e = names[2];
  router.next.push('cut');
  await post('create', { student: uid(e) });
  assert.equal(row(e).state, 'unclear');
  await post('create', { student: uid(e) });
  assert.equal(postsFor(e), 1);
  await post('clear', { id: row(e).id });
  const lost = router.keys.find(k => k.name.startsWith(`plaksha-${uid(e)}-lost`));
  assert.equal(lost.disabled, true);
  await post('create', { student: uid(e) });
  assert.equal(row(e).state, 'created');
  assert.equal(router.keys.filter(k => k.name === `plaksha-${uid(e)}` && !k.disabled).length, 1);
});

test('a refusal stops the rest and may be repeated; a restart in the middle counts as unclear', async () => {
  router.next.push(402);
  const r = await post('create', { student: [uid(names[3]), uid(names[4])] });
  assert.equal(r.status, 303);
  assert.equal(row(names[3]).state, 'failed');
  assert.equal(row(names[4]), undefined);
  await post('create', { student: uid(names[3]) });
  assert.equal(row(names[3]).state, 'created');
  db.run("INSERT INTO student_keys(user_id, name, email, limit_usd, state) VALUES(?, 'x', ?, 5, 'creating')", uid(names[4]), names[4]);
  await page();
  assert.equal(row(names[4]).state, 'unclear');
  db.run('DELETE FROM student_keys WHERE user_id = ?', uid(names[4]));
});

test('a key already on OpenRouter under the student’s name blocks a second one', async () => {
  const e = names[4];
  router.keys.push({ hash: 'old', name: `plaksha-${uid(e)}`, limit: 5, usage: 0, disabled: false });
  await post('create', { student: uid(e) });
  assert.equal(postsFor(e), 0);
  assert.equal(row(e).state, 'unclear');
  await post('clear', { id: row(e).id });
  router.next.push('nolimit');
  await post('create', { student: uid(e) });
  assert.ok(row(e).disabled_at, 'a key without the limit is disabled at once');
});

test('1 email per student with their own key; a failed email sends the same key again', async () => {
  const c = await post('confirm', { what: 'send' });
  assert.match(c.text, /4 separate emails/);
  assert.match(c.text, /k\.one@gmail\.com/);
  assert.doesNotMatch(c.text, /k\.five@gmail\.com/);
  const before = mail.sent.length, posts = router.posts.length;
  // The first email cannot leave; the transport list refuses it once.
  const push = mail.sent.push; let broken = true;
  mail.sent.push = function (m) { if (broken && m.to === names[0]) { broken = false; throw new Error('mail server down'); } return push.call(this, m); };
  await post('send', { student: names.map(uid) });
  assert.equal(row(names[0]).mail, 'failed');
  assert.match(await page(), /emails that failed/);
  await post('send', { student: names.map(uid) });
  await post('send', { student: names.map(uid) });
  const out = mail.sent.slice(before);
  assert.equal(out.length, 4);
  for (const m of out) {
    const k = router.keys.find(x => x.hash === row(m.to).hash);
    assert.ok(m.text.includes(k.secret), 'the key in the email is the key of its address');
    assert.equal((m.text.match(/sk-or-v1/g) || []).length, 1);
  }
  assert.equal(router.posts.length, posts, 'no new key was made for the failed email');
});

test('a key moved to another student cannot be sent', async () => {
  const [a, b] = [names[0], names[1]];
  const mine = row(a).key_enc;
  db.run("UPDATE student_keys SET key_enc = ?, mail = 'failed' WHERE user_id = ?", row(b).key_enc, uid(a));
  const n = mail.sent.length;
  await post('send', { student: uid(a) });
  assert.equal(mail.sent.length, n);
  db.run("UPDATE student_keys SET key_enc = ?, mail = 'sent' WHERE user_id = ?", mine, uid(a));
});

test('the spending is shown, and 1 key or all keys can be disabled', async () => {
  router.keys.find(k => k.hash === row(names[0]).hash).usage = 1.25;
  await post('usage');
  assert.match(await page(), /\$1\.25/);
  await post('disable', { id: row(names[0]).id });
  assert.equal(router.keys.filter(k => k.name.startsWith('plaksha-') && !k.disabled).length, 3);
  await post('disable', {});
  assert.equal(router.keys.filter(k => k.name.startsWith('plaksha-') && !k.disabled).length, 3, 'a form without a choice disables nothing');
  await post('disable', { all: '1' });
  assert.equal(router.keys.filter(k => k.name.startsWith('plaksha-') && !k.disabled).length, 0);
});

test('no key is readable in the database, on the page or in the logs', async () => {
  const stored = JSON.stringify([db.all('SELECT * FROM student_keys'), db.all('SELECT * FROM agent_log')]);
  for (const t of [stored, await page(), logged.join('\n')]) assert.doesNotMatch(t, /sk-or-v1|management-secret/);
});

test('only a program that gives keys has them: a HIT group is not offered and gets none', async () => {
  const e = 'hit.one@gmail.com';
  await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: e, institution: 'HIT', code: 'h-1', programme: 'ase' } });
  await signInDev(e);
  const hit = db.get("SELECT id FROM groups WHERE code = 'h-1'").id;
  db.run('INSERT INTO key_requests(user_id, at) VALUES(?, ?)', uid(e), db.now());
  const n = router.posts.length;
  await req('POST', '/teacher/keys/create', { jar: teacher.jar, form: { group: hit, student: uid(e) } });
  await K.createFor(db.get('SELECT * FROM groups WHERE id = ?', hit), [uid(e)]);
  assert.equal(router.posts.length, n);
  const p = (await req('GET', `/teacher/keys?group=${hit}`, { jar: teacher.jar })).text;
  assert.ok(!p.includes(e) && p.includes(names[0]), 'the page opens on the group that gets keys');
});
