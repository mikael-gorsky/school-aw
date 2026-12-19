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
// The group follows the real Plaksha calendar. Move every session a day apart
// into the future, so that the tests below do not depend on today's date, and
// give each session its quizzes, as the server does every 10 minutes.
const { ensureLessonQuizzes } = await import('../server/quiz.js');
for (const l of db.all('SELECT * FROM lessons WHERE group_id = ?', g.id)) {
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(24 * l.number), iso(24 * l.number + 1.5), l.id);
  ensureLessonQuizzes(db.get('SELECT * FROM lessons WHERE id = ?', l.id), 'ase-plaksha');
}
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

// Owner, 16 December 2026: the teacher's answer to the exercise a written task
// comes from stays hidden on Study alone until that test closes; from session 3
// on, each task has its own wording and a guide for the teacher.
test('the teacher\'s answer to a written task\'s exercise is hidden until its test closes', async () => {
  const l3 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 3', g.id);
  const l4 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 4', g.id);
  // Session 3 is ahead: its test (from module 9, exercise e5) has not closed.
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(20), iso(21.5), l3.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(44), iso(45.5), l4.id);
  await req('POST', '/study/9/practice', { jar: s.jar, form: { exercise: 'e5', answer: 'Several times the tokens of one agent.' } });
  let page = (await req('GET', '/study/9', { jar: s.jar })).text;
  assert.match(page, /The teacher’s answer appears here when the test after session 3 closes\./);
  const ex = page.split('id="e5"')[1].split('</form>')[0];
  assert.doesNotMatch(ex, /teacher’s answer<\/p>/);
  // Once the test has closed, the answer shows.
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-26), iso(-24.5), l3.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-2), iso(-0.5), l4.id);
  page = (await req('GET', '/study/9', { jar: s.jar })).text;
  assert.match(page.split('id="e5"')[1].split('</form>')[0], /teacher’s answer<\/p>/);
  assert.doesNotMatch(page, /appears here when the test after session 3 closes/);
});

test('from session 3 on, a task asks for a point from the session, with a guide for the teacher', async () => {
  const { writtenTasks } = await import('../server/content.js');
  const w = writtenTasks('ase-plaksha');
  for (let n = 3; n <= 10; n++) {
    assert.match(w.tasks[n].task, new RegExp(`from session ${n}`), `session ${n}`);
    assert.ok(w.tasks[n].own && w.tasks[n].model.length > 100, `session ${n}`);
  }
  assert.equal(w.tasks[1].own, false);
  const page = (await req('GET', `/teacher/written?group=${g.id}`, { jar: teacher.jar })).text;
  assert.match(page, /what a passing answer contains/);
});

// Owner, 17 December 2026: a question the session did not teach can be taken
// out of the score by clearing its right answer.
test('a question taken out of the score is shown as not counted, and the score counts the rest', async () => {
  const l2 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 2', g.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-50), iso(-48.5), l1.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-1), iso(0.5), l2.id);
  for (const n of [3, 4]) db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE group_id = ? AND number = ?', iso(24 * n), iso(24 * n + 1.5), g.id, n);
  const items = db.all("SELECT * FROM items WHERE lesson_id = ? AND kind = 'after' ORDER BY seq", l1.id);
  const { groupMatrix, personLive } = await import('../server/model.js');
  const before = groupMatrix(g.id).lessons[0].kinds.after.scored;
  const saved = items[0].correct;
  db.run('UPDATE items SET correct = NULL WHERE id = ?', items[0].id);
  try {
    assert.equal(groupMatrix(g.id).lessons[0].kinds.after.scored, before - 1);
    const page = (await req('GET', '/class', { jar: s.jar })).text;
    assert.match(page, /This question is not counted in your score\./);
    assert.match(page, new RegExp(`of ${items.length - 1} right`));
  } finally {
    db.run('UPDATE items SET correct = ? WHERE id = ?', saved, items[0].id);
  }
});

// Owner, 17 December 2026: each quiz names the session it is about.
test('the quiz after a session names it and its date; the quiz before says it has not been held', async () => {
  const l2 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 2', g.id);
  const l3 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 3', g.id);
  // Session 2 ended an hour ago; session 3 is tomorrow. Both quizzes are open.
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-50), iso(-48.5), l1.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-2.5), iso(-1), l2.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(22), iso(23.5), l3.id);
  const day = new Date(iso(-2.5)).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: 'Asia/Kolkata' });
  const page = (await req('GET', '/class', { jar: s.jar })).text;
  assert.ok(page.includes(`This quiz is about session 2, held on ${day}. What did you learn and remember from it?`));
  assert.ok(page.includes('This quiz is about session 3, which has not been held yet. Answer from what you know now: it has not been taught, and there is nothing to prepare.'));
});

// Owner, 17 December 2026: a student who joined late gets the closed tests
// reopened for them alone, without seeing their right answers meanwhile.
test('a test reopened for one late student opens for them alone, hides its answers and waits to be marked', async () => {
  await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'w.late@gmail.com', institution: 'Plaksha University', code: 'MSAI-W', programme: 'ase-plaksha' } });
  const late = await signInDev('w.late@gmail.com');
  const lateId = db.get("SELECT id FROM users WHERE email = 'w.late@gmail.com'").id;
  const l2 = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 2', g.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-50), iso(-48.5), l1.id);
  db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE id = ?', iso(-2), iso(-0.5), l2.id);
  for (const n of [3, 4]) db.run('UPDATE lessons SET starts_at = ?, ends_at = ? WHERE group_id = ? AND number = ?', iso(24 * n), iso(24 * n + 1.5), g.id, n);
  const items = db.all("SELECT * FROM items WHERE lesson_id = ? AND kind = 'after' ORDER BY seq", l1.id);
  // Closed for everyone: the late student sees the review, with right answers.
  let page = (await req('GET', '/class', { jar: late.jar })).text;
  assert.match(page, /quiz after session 1[^]*?open to review/);
  db.run("INSERT INTO quiz_extensions(user_id, lesson_id, kind, closes_at) VALUES(?, ?, 'after', ?)", lateId, l1.id, iso(48));
  page = (await req('GET', '/class', { jar: late.jar })).text;
  assert.match(page, new RegExp(`name="lesson" value="${l1.id}"><input type="hidden" name="kind" value="after">`));
  assert.doesNotMatch(page, /quiz after session 1[^<]*<span class="r">[^<]*open to review/);
  // Not for the others.
  assert.doesNotMatch((await req('GET', '/class', { jar: s.jar })).text, new RegExp(`name="lesson" value="${l1.id}"><input type="hidden" name="kind" value="after">`));
  // The late student answers; the teacher cannot mark until it closes for them.
  await req('POST', '/class/quiz', { jar: late.jar, form: { lesson: String(l1.id), kind: 'after', [`q${items[0].id}`]: items[0].correct, written: 'My late answer.' } });
  assert.equal(db.get('SELECT choice FROM answers WHERE item_id = ? AND user_id = ?', items[0].id, lateId).choice, items[0].correct);
  // While the test is open for the student, no figure shows its score.
  const M = await import('../server/model.js');
  const scoreOf = () => M.personLive(M.groupMatrix(g.id), lateId).scores[M.groupMatrix(g.id).lessons.findIndex(x => x.id === l1.id)];
  assert.equal(scoreOf(), null);
  assert.match((await req('GET', `/teacher/written?group=${g.id}`, { jar: teacher.jar })).text, /The test is reopened for this student until/);
  await req('POST', '/teacher/written/mark', { jar: teacher.jar, form: { group: String(g.id), lesson: String(l1.id), user: String(lateId), mark: 'pass' } });
  assert.equal(db.get('SELECT mark FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, lateId).mark, null);
  // Once it closes for them, the teacher marks it.
  db.run('UPDATE quiz_extensions SET closes_at = ? WHERE user_id = ?', iso(-0.1), lateId);
  assert.ok(scoreOf() > 0);
  await req('POST', '/teacher/written/mark', { jar: teacher.jar, form: { group: String(g.id), lesson: String(l1.id), user: String(lateId), mark: 'pass' } });
  assert.equal(db.get('SELECT mark FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, lateId).mark, 'pass');
  await req('POST', '/class/quiz', { jar: late.jar, form: { lesson: String(l1.id), kind: 'after', written: 'Too late.' } });
  assert.equal(db.get('SELECT text FROM written_answers WHERE lesson_id = ? AND user_id = ?', l1.id, lateId).text, 'My late answer.');
});
