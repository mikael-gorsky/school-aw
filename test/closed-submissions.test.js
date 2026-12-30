// The teacher can close the submissions of a project for a group and give a
// student more time (decision of 30 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop, realFetch } from './helpers.js';

globalThis.fetch = async () => new Response('{}', { status: 404 });
after(() => { globalThis.fetch = realFetch; return stop(); });

const teacher = await signInDev('teacher@example.com');
const permit = (emails, code, institution, programme) => req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails, institution, code, programme } });
await permit('ravi.k@gmail.com', 'MSAI-9', 'Plaksha University', 'ase-plaksha');
await permit('asha.k@gmail.com', 'MSAI-9', 'Plaksha University', 'ase-plaksha');
await permit('dana.l@gmail.com', '62121-9', 'Holon Institute of Technology', 'ase');
const student = async email => { const s = await signInDev(email); return { jar: s.jar, ...db.get('SELECT id, group_id FROM users WHERE email = ?', email) }; };
const ravi = await student('ravi.k@gmail.com'), asha = await student('asha.k@gmail.com'), dana = await student('dana.l@gmail.com');
const submit = (s, repo) => req('POST', '/projects/submit', { jar: s.jar, form: { kind: 'tribunal', repo, app: 'https://my-tribunal.example.com' } });
const row = s => { const r = db.get("SELECT * FROM projects WHERE user_id = ? AND kind = 'tribunal'", s.id); return r ? { ...r } : null; };
const page = async s => (await req('GET', '/projects?kind=tribunal', { jar: s.jar })).text;
const FORM = /action="\/projects\/submit"/, CLOSED = /Submissions for the Tribunal are closed\. The deadline was 29 December at 23:55 India time\./;
const ago = '2026-01-01T00:00:00.000Z', ahead = new Date(Date.now() + 36e5).toISOString();

test('submissions stay open until the teacher closes them', async () => {
  await submit(ravi, 'https://github.com/ravi/tribunal');
  assert.equal(row(ravi).repo, 'https://github.com/ravi/tribunal');
  db.run("INSERT INTO project_closings(group_id, kind, closes_at) VALUES(?, 'tribunal', ?)", ravi.group_id, ahead);
  assert.match(await page(ravi), FORM);
});

test('closed submissions change nothing and show what was handed in', async () => {
  db.run("UPDATE project_closings SET closes_at = ? WHERE group_id = ?", ago, ravi.group_id);
  const before = row(ravi);
  await submit(ravi, 'https://github.com/ravi/other');
  assert.deepEqual(row(ravi), before);
  await submit(asha, 'https://github.com/asha/tribunal');
  assert.equal(row(asha), null);
  const p = await page(ravi);
  assert.match(p, CLOSED);
  assert.doesNotMatch(p, FORM);
  assert.ok(p.includes('https://github.com/ravi/tribunal') && p.includes('https://my-tribunal.example.com'));
  assert.doesNotMatch(await page(asha), /Submit the link when the repository is ready/);
});

test('a student with more time can submit until the new date, and the others cannot', async () => {
  db.run("INSERT INTO project_extensions(user_id, kind, closes_at) VALUES(?, 'tribunal', ?)", asha.id, ahead);
  assert.match(await page(asha), FORM);
  await submit(asha, 'https://github.com/asha/tribunal');
  assert.equal(row(asha).repo, 'https://github.com/asha/tribunal');
  assert.doesNotMatch(await page(ravi), FORM);
  db.run('UPDATE project_extensions SET closes_at = ? WHERE user_id = ?', ago, asha.id);
  assert.match(await page(asha), CLOSED);
});

test('another group is not affected', async () => {
  assert.match(await page(dana), FORM);
  await submit(dana, 'https://github.com/dana/tribunal');
  assert.equal(row(dana).repo, 'https://github.com/dana/tribunal');
});
