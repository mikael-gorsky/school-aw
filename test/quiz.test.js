// The quizzes before and after each lesson (decision of 9 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';
import { addLesson, groupMatrix, personLive } from '../server/model.js';
import { quizState, windowOf, syncQuizzes } from '../server/quiz.js';

after(stop);
const DAY = 864e5, H = 36e5;
const iso = ms => new Date(ms).toISOString();
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'quiz.one@gmail.com, quiz.two@gmail.com', institution: 'Test', code: 'quiz-1', programme: 'ase' } });
const g = db.get("SELECT * FROM groups WHERE code = 'quiz-1'");
const one = await signInDev('quiz.one@gmail.com');
const u1 = db.get("SELECT * FROM users WHERE email = 'quiz.one@gmail.com'");
const kindOf = (l, kind) => db.all('SELECT * FROM items WHERE lesson_id = ? AND kind = ? ORDER BY seq', l.id, kind);

test('a lesson gets 3 general questions before it and 10 specific ones after it', () => {
  const l = addLesson(g.id, 1, [12], iso(Date.now() + 2 * DAY), null, { endsAt: iso(Date.now() + 2 * DAY + 3 * H) });
  assert.equal(kindOf(l, 'before').length, 3);
  assert.equal(kindOf(l, 'after').length, 10);
  // A lesson of 2 modules keeps the same sizes and takes from both.
  const l2 = addLesson(g.id, 2, [12, 13], iso(Date.now() + 9 * DAY), null, { endsAt: iso(Date.now() + 9 * DAY + 3 * H) });
  assert.equal(kindOf(l2, 'before').length, 3);
  assert.deepEqual([...new Set(kindOf(l2, 'after').map(i => i.label))], ['Module 12', 'Module 13']);
});

test('the quizzes open and close by the calendar', () => {
  const s = Date.parse('2026-12-15T14:00:00Z');
  const l = { starts_at: iso(s), ends_at: iso(s + 3 * H) };
  assert.deepEqual(windowOf(l, 'before'), { opens: s - 3 * DAY, closes: s });
  assert.deepEqual(windowOf(l, 'after'), { opens: s + 3 * H, closes: s + 3 * H + 3 * DAY });
  assert.equal(quizState(l, 'before', s - 4 * DAY), 'coming');
  assert.equal(quizState(l, 'before', s - DAY), 'open');
  assert.equal(quizState(l, 'before', s + H), 'closed');
  assert.equal(quizState(l, 'after', s + H), 'coming');
  assert.equal(quizState(l, 'after', s + 2 * DAY), 'open');
  assert.equal(quizState(l, 'after', s + 4 * DAY), 'closed');
});

test('a lesson long past gets no quiz, since nobody could take it', () => {
  const l = addLesson(g.id, 3, [11], iso(Date.now() - 20 * DAY), null, { endsAt: iso(Date.now() - 20 * DAY + 3 * H) });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM items WHERE lesson_id = ?', l.id).n, 0);
  syncQuizzes();
  assert.equal(db.get('SELECT COUNT(*) AS n FROM items WHERE lesson_id = ?', l.id).n, 0);
  assert.equal(db.get('SELECT state FROM lessons WHERE id = ?', l.id).state, 'ended');
});

test('a student answers an open quiz, may change the answers, and cannot answer a closed one', async () => {
  const l = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 1', g.id);
  const [q1, q2] = kindOf(l, 'before');
  const page = (await req('GET', '/class', { jar: one.jar })).text;
  assert.match(page, /quiz before lesson 1/);
  assert.match(page, new RegExp(`name="q${q1.id}"`));
  let r = await req('POST', '/class/quiz', { jar: one.jar, form: { lesson: l.id, kind: 'before', [`q${q1.id}`]: 'a', [`q${q2.id}`]: 'b' } });
  assert.equal(r.status, 303);
  await req('POST', '/class/quiz', { jar: one.jar, form: { lesson: l.id, kind: 'before', [`q${q1.id}`]: 'c' } });
  assert.equal(db.get('SELECT choice FROM answers WHERE item_id = ? AND user_id = ?', q1.id, u1.id).choice, 'c');
  assert.equal(db.get('SELECT choice FROM answers WHERE item_id = ? AND user_id = ?', q2.id, u1.id).choice, 'b');
  // The quiz after the lesson has not opened yet.
  const a1 = kindOf(l, 'after')[0];
  r = await req('POST', '/class/quiz', { jar: one.jar, form: { lesson: l.id, kind: 'after', [`q${a1.id}`]: 'a' } });
  assert.equal(db.get('SELECT * FROM answers WHERE item_id = ?', a1.id), undefined);
  // A question of one quiz cannot be answered through the form of another.
  await req('POST', '/class/quiz', { jar: one.jar, form: { lesson: l.id, kind: 'before', [`q${a1.id}`]: 'a' } });
  assert.equal(db.get('SELECT * FROM answers WHERE item_id = ?', a1.id), undefined);
});

test('a student of another group cannot answer this group’s quiz', async () => {
  await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'quiz.other@gmail.com', institution: 'Test', code: 'quiz-2', programme: 'ase' } });
  const other = await signInDev('quiz.other@gmail.com');
  const l = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 1', g.id);
  const q = kindOf(l, 'before')[2];
  await req('POST', '/class/quiz', { jar: other.jar, form: { lesson: l.id, kind: 'before', [`q${q.id}`]: 'a' } });
  assert.equal(db.get('SELECT * FROM answers WHERE item_id = ?', q.id), undefined);
});

test('scores count only when a quiz has closed, before and after apart', () => {
  const l = db.get('SELECT * FROM lessons WHERE group_id = ? AND number = 1', g.id);
  const before = kindOf(l, 'before');
  assert.equal(groupMatrix(g.id).lessons.length, 0);
  // After the lesson starts, the quiz before it is closed and scored.
  const m = groupMatrix(g.id, Date.parse(l.starts_at) + H);
  assert.equal(m.lessons.length, 1);
  assert.equal(m.lessons[0].kinds.before.n, 3);
  assert.equal(m.lessons[0].kinds.after.n, 0);
  const me = personLive(m, u1.id);
  const right = before.filter(it => ({ [before[0].id]: 'c', [before[1].id]: 'b' })[it.id] === it.correct).length;
  assert.equal(me.beforeScores[0], Math.round((right / 3) * 100));
  assert.equal(me.scores[0], null);
  // The quiz before a lesson is never part of any grade, so it does not count
  // towards engagement (decision of 9 December 2026).
  assert.equal(me.eng, null);
  assert.equal(me.answered, 0);
});

test('the teacher sees the quizzes and the answers of the class; nobody starts a lesson any more', async () => {
  const page = (await req('GET', `/teacher/class?group=${g.id}`, { jar: teacher.jar })).text;
  assert.match(page, /quiz before lesson 1/);
  assert.doesNotMatch(page, /Start lesson/);
  const r = await req('POST', '/teacher/class/act', { jar: teacher.jar, form: { group: g.id, action: 'start', lesson: db.get('SELECT id FROM lessons WHERE group_id = ? AND number = 1', g.id).id } });
  assert.equal(r.status, 303);
  assert.equal(db.get('SELECT state FROM lessons WHERE group_id = ? AND number = 1', g.id).state, 'planned');
});
