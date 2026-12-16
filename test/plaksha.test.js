// The Plaksha course: its own schedule in India time, a test after each
// session that closes at the next session, and the Tribunal as its only
// project (decision of 9 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';
import { windowOf, quizState } from '../server/quiz.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/join-link', { jar: teacher.jar, form: { institution: 'Plaksha University', code: 'MSAI', programme: 'ase-plaksha', word: 'plaksha-t' } });
const g = db.get("SELECT * FROM groups WHERE code = 'MSAI'");
const lessons = () => db.all('SELECT * FROM lessons WHERE group_id = ? ORDER BY number', g.id);

test('the new group gets its 10 sessions in India time', () => {
  const ls = lessons();
  assert.equal(ls.length, 10);
  // 13:30 in India is 08:00 UTC; the second session on 21 December starts at 15:15.
  assert.equal(ls[0].starts_at, '2026-12-14T08:00:00.000Z');
  assert.equal(ls[5].starts_at, '2026-12-21T09:45:00.000Z');
  assert.equal(ls[5].ends_at, '2026-12-21T11:15:00.000Z');
  assert.deepEqual(JSON.parse(ls[0].modules), [1, 2, 4, 5]);
});

test('each session has a test of 3 questions before it and 10 after it', () => {
  for (const l of lessons()) {
    // A test that has already closed is never added (see ensureLessonQuizzes),
    // so the test before a session that has started has no questions.
    const started = Date.parse(l.starts_at) <= Date.now();
    assert.equal(db.get("SELECT COUNT(*) AS n FROM items WHERE lesson_id = ? AND kind = 'before'", l.id).n, started ? 0 : 3);
    // A test after a session that is still open has its 10 questions. (One
    // that closed before the group was made may or may not have them: while
    // the sessions are added one by one, a session does not yet know the one
    // that closes its test.)
    if (windowOf(l, 'after').closes > Date.now()) assert.equal(db.get("SELECT COUNT(*) AS n FROM items WHERE lesson_id = ? AND kind = 'after'", l.id).n, 10, `session ${l.number}`);
  }
});

test('the test before a session opens when the previous session ends and closes when it starts', () => {
  const ls = lessons();
  const w = n => windowOf(ls[n - 1], 'before');
  assert.equal(w(1).opens, Date.parse(ls[0].starts_at) - 3 * 864e5);   // session 1: 3 days before
  assert.equal(w(2).opens, Date.parse(ls[0].ends_at));                // 15 Dec: when the session on 14 Dec ends
  assert.equal(w(5).opens, Date.parse(ls[3].ends_at));                // first on 21 Dec: when the session on 17 Dec ends
  assert.equal(w(6).opens, w(5).opens);                               // second on 21 Dec: together with the first
  assert.equal(w(8).opens, Date.parse(ls[6].ends_at));                // first on 23 Dec: when the only session on 22 Dec ends
  assert.equal(w(9).opens, w(8).opens);                               // evening on 23 Dec: together with the first (owner, 16 December 2026)
  for (let n = 1; n <= 10; n++) assert.equal(w(n).closes, Date.parse(ls[n - 1].starts_at));
});

test('each test closes at the session the course outline names', () => {
  const ls = lessons();
  const due = n => new Date(windowOf(ls[n - 1], 'after').closes).toISOString();
  assert.equal(due(1), ls[1].starts_at);            // 14 Dec, due at the session on 15 Dec
  assert.equal(due(4), ls[4].starts_at);            // 17 Dec, due at the first session on 21 Dec
  assert.equal(due(5), ls[6].starts_at);            // first on 21 Dec, due at the first on 22 Dec
  assert.equal(due(6), ls[7].starts_at);            // second on 21 Dec, due on 23 Dec
  assert.equal(due(7), ls[7].starts_at);            // only one on 22 Dec, due on 23 Dec
  assert.equal(due(8), ls[9].starts_at);            // first on 23 Dec, due on 24 Dec
  assert.equal(new Date(windowOf(ls[8], 'after').closes).toISOString(), new Date(Date.parse(ls[8].ends_at) + 2 * 864e5).toISOString()); // evening on 23 Dec: 2 days after
  assert.equal(windowOf(ls[0], 'after').opens, Date.parse(ls[0].ends_at));
  assert.equal(quizState(ls[0], 'after', Date.parse('2026-12-14T10:00:00Z')), 'open');
  assert.equal(quizState(ls[0], 'after', Date.parse('2026-12-15T08:00:00Z')), 'closed');
});

test('a Plaksha student sees India time, only the Tribunal, its deadlines and the field for the app', async () => {
  await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'ravi.p@gmail.com', institution: 'Plaksha University', code: 'MSAI', programme: 'ase-plaksha' } });
  const s = await signInDev('ravi.p@gmail.com');
  const prog = (await req('GET', '/program', { jar: s.jar })).text;
  assert.match(prog, /India time/);
  assert.match(prog, /13:30/);
  const p = (await req('GET', '/projects', { jar: s.jar })).text;
  assert.doesNotMatch(p, /individual project ·/);
  assert.match(p, /Checkpoint/);
  assert.match(p, /name="app"/);
  assert.match(p, /12:00/);
});

// Decision of 15 December 2026: the teacher may keep a test open longer.
test('a close set by the teacher keeps the test after a session open', () => {
  const l = { ...lessons()[0] };
  const later = '2026-12-16T08:00:00.000Z';
  assert.equal(windowOf({ ...l, after_closes: later }, 'after').closes, Date.parse(later));
  assert.equal(quizState({ ...l, after_closes: later }, 'after', Date.parse('2026-12-15T10:00:00Z')), 'open');
  assert.equal(quizState(l, 'after', Date.parse('2026-12-15T10:00:00Z')), 'closed');
});
