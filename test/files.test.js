// Course files for each group (decision of 9 December 2026): uploads and
// links, for one or several groups, downloads recorded per student.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop, base, realFetch } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.one@gmail.com', institution: 'Test', code: 'f-1', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.two@gmail.com', institution: 'Test', code: 'f-2', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.three@gmail.com', institution: 'Test', code: 'f-3', programme: 'ase' } });
const g1 = db.get("SELECT id FROM groups WHERE code = 'f-1'").id, g2 = db.get("SELECT id FROM groups WHERE code = 'f-2'").id;
const upload = (jar, q, body, type = 'application/pdf') => realFetch(`${base}/teacher/files/upload?${new URLSearchParams(q)}`, { method: 'POST', headers: { cookie: jar.cookie, 'content-type': type }, body });

test('the teacher uploads 1 file for 2 groups; a student downloads it, and the download is recorded', async () => {
  const r = await upload(teacher.jar, { name: 'Lesson 1 slides', description: 'The slides of lesson 1.', groups: `${g1},${g2}`, filename: 'slides.pdf' }, Buffer.from('%PDF-1.4 sample'));
  assert.equal(r.status, 200);
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  assert.equal(f.size, 15);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM file_groups WHERE file_id = ?', f.id).n, 2);
  const s = await signInDev('f.one@gmail.com');
  assert.match((await req('GET', '/program', { jar: s.jar })).text, /Lesson 1 slides[\s\S]*The slides of lesson 1\./);
  const d = await realFetch(`${base}/files/${f.id}`, { headers: { cookie: s.jar.cookie } });
  assert.equal(d.status, 200);
  assert.match(d.headers.get('content-disposition'), /attachment; filename="Lesson 1 slides\.pdf"/);
  assert.equal(await d.text(), '%PDF-1.4 sample');
  const u = db.get("SELECT id FROM users WHERE email = 'f.one@gmail.com'");
  assert.equal(db.get('SELECT COUNT(*) AS n FROM downloads WHERE file_id = ? AND user_id = ?', f.id, u.id).n, 1);
  const page = (await req('GET', '/teacher/files', { jar: teacher.jar })).text;
  assert.match(page, /downloaded by 1 of 1/);
});

test('a student of another group can neither see nor download the file', async () => {
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  const s = await signInDev('f.three@gmail.com');
  assert.doesNotMatch((await req('GET', '/program', { jar: s.jar })).text, /Lesson 1 slides/);
  assert.equal((await req('GET', `/files/${f.id}`, { jar: s.jar })).status, 404);
  assert.equal((await req('GET', `/files/${f.id}`)).status, 401);
});

test('a link is recorded and sends the student on', async () => {
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Lecture video'], ['url', 'https://u.pcloud.link/publink/show?code=abc'], ['groups', String(g2)]] });
  const f = db.get("SELECT * FROM files WHERE name = 'Lecture video'");
  const s = await signInDev('f.two@gmail.com');
  const r = await req('GET', `/files/${f.id}`, { jar: s.jar });
  assert.equal(r.status, 303);
  assert.equal(r.location, 'https://u.pcloud.link/publink/show?code=abc');
  assert.equal(db.get('SELECT COUNT(*) AS n FROM downloads WHERE file_id = ?', f.id).n, 1);
});

test('only https links, a description of at most 200 characters, and no upload by a student', async () => {
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Bad link'], ['url', 'http://example.com/x'], ['groups', String(g1)]] });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM files WHERE name = 'Bad link'").n, 0);
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Long'], ['url', 'https://example.com/x'], ['description', 'x'.repeat(300)], ['groups', String(g1)]] });
  assert.equal(db.get("SELECT description FROM files WHERE name = 'Long'").description.length, 200);
  const s = await signInDev('f.one@gmail.com');
  assert.equal((await upload(s.jar, { name: 'Mine', groups: String(g1), filename: 'a.pdf' }, Buffer.from('x'))).status, 403);
});

test('deleting a file removes it for every group', async () => {
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  await req('POST', '/teacher/files/delete', { jar: teacher.jar, form: { id: f.id } });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM files WHERE id = ?', f.id).n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM file_groups WHERE file_id = ?', f.id).n, 0);
});
