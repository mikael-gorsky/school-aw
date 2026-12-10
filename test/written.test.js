// The written task of the Plaksha tests (decisions of 10 December 2026): the
// student answers it while the test is open, only the teacher marks it after
// the test closes, and it carries 30% of the test's score.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/join-link', { jar: teacher.jar, form: { institution: 'Plaksha University', code: 'MSAI-W', programme: 'ase-plaksha', word: 'plaksha-w' } });
const g = db.get("SELECT * FROM groups WHERE code = 'MSAI-W'");
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'w.student@gmail.com', institution: 'Plaksha University', code: 'MSAI-W', programme: 'ase-plaksha' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'w.hit@gmail.com', institution: 'Test', code: 'w-hit', programme: 'ase' } });
assert.equal(db.get("SELECT group_id FROM users WHERE email = 'w.student@gmail.com'")?.group_id ?? db.get("SELECT group_id FROM permitted WHERE email = 'w.student@gmail.com'")?.group_id, g.id);
const s = await signInDev('w.student@gmail.com');
const uid = db.get("SELECT id FROM users WHERE email = 'w.student@gmail.com'").id;
const l1 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 1', g.id);
const iso = h => new Date(Date.now() + h * 36e5).toISOString();
const ANSWER = 'It does not say which speed matters or what may get worse. Rewrite: make the report run faster on a full month of orders, keep it as easy to change as now, and return a plan first.';

test('the test after session 1 ends with its written task and pass condition', async () => {
  // Session 1 ended half an hour ago; its test is open until session 2.
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-2), iso(-0.5), l1.id);
  const page = (await req('GET', '/class', { jar: s.jar })).text;
  assert.match(page, /written task/);
  assert.match(page, /You are asked to &#39;make this faster&#39;|You are asked to 'make this faster'/);
  assert.match(page, /Pass condition: Names at least 2 things the instruction leaves out/);
  assert.match(page, /Your teacher marks this task as passed or not passed against the pass condition\./);
});

test('the student saves and changes the answer while the test is open; the teacher cannot mark it yet', async () => {
  const choices = Object.fromEntries(db.all("SELECT id, correct FROM items WHERE lesson_id = ? AND kind = 'after'", l1.id).map(i => [`q${i.id}`, i.correct]));
  let r = await req('POST', '/class/quiz', { jar: s.jar, form: { lesson: String(l1.id), kind: 'after', written: 'A first draft.', ...choices } });
  assert.equal(r.status, 303);
  r = await req('POST', '/class/quiz', { jar: s.jar, form: { lesson: String(l1.id), kind: 'after', written: ANSWER } });
  assert.equal(db.get('SELECT text FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, uid).text, ANSWER);
  await req('POST', '/teacher/written/mark', { jar: teacher.jar, form: { group: String(g.id), lesson: String(l1.id), user: String(uid), mark: 'pass' } });
  assert.equal(db.get('SELECT mark FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, uid).mark, null);
  assert.match((await req('GET', `/teacher/written?group=${g.id}`, { jar: teacher.jar })).text, /the test is open; you mark it after it closes/);
});

test('after the test closes, the teacher marks it, and it carries 30% of the score', async () => {
  // Session 2 has started, so the test of session 1 is closed.
  const l2 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 2', g.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-50), iso(-48.5), l1.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-1), iso(0.5), l2.id);
  const { groupMatrix, personLive } = await import('../server/model.js');
  // Unmarked: the multiple-choice questions alone, all right.
  assert.equal(personLive(groupMatrix(g.id), uid).scores[0], 100);
  assert.match((await req('GET', '/class', { jar: s.jar })).text, /Waiting for your teacher&#39;s mark|Waiting for your teacher's mark/);

  const page = (await req('GET', `/teacher/written?group=${g.id}`, { jar: teacher.jar })).text;
  assert.match(page, /0 of 1 marked/);
  assert.ok(page.includes('return a plan first'));
  assert.match(page, /model answer, from the study page of module 1/);

  await req('POST', '/teacher/written/mark', { jar: teacher.jar, form: { group: String(g.id), lesson: String(l1.id), user: String(uid), mark: 'fail' } });
  assert.equal(personLive(groupMatrix(g.id), uid).scores[0], 70);
  await req('POST', '/teacher/written/mark', { jar: teacher.jar, form: { group: String(g.id), lesson: String(l1.id), user: String(uid), mark: 'pass' } });
  assert.equal(personLive(groupMatrix(g.id), uid).scores[0], 100);
  assert.match((await req('GET', '/class', { jar: s.jar })).text, /Written task · Passed/);
  // A closed test takes no new answer.
  await req('POST', '/class/quiz', { jar: s.jar, form: { lesson: String(l1.id), kind: 'after', written: 'Too late.' } });
  assert.equal(db.get('SELECT text FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, uid).text, ANSWER);
  // The answer and its mark are in the student's own data.
  const data = (await req('GET', '/account/data.json', { jar: s.jar })).text;
  assert.ok(data.includes('written_tasks') && data.includes('return a plan first'));
});

test('a student cannot mark, and HIT tests have no written task', async () => {
  await req('POST', '/teacher/written/mark', { jar: s.jar, form: { lesson: String(l1.id), user: String(uid), mark: 'fail' } });
  assert.equal(db.get('SELECT mark FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, uid).mark, 'pass');
  const hit = await signInDev('w.hit@gmail.com');
  assert.doesNotMatch((await req('GET', '/class', { jar: hit.jar })).text, /written task/);
  const hitGroup = db.get("SELECT id FROM groups WHERE code = 'w-hit'").id;
  assert.match((await req('GET', `/teacher/written?group=${hitGroup}`, { jar: teacher.jar })).text, /The tests of this group have no written task\./);
});
