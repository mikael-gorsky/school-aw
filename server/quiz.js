// The lesson quizzes. Students found it too distracting to answer exercises
// during a lesson, so each lesson has 2 quizzes instead (decision of
// 9 December 2026):
// - before: 3 general questions on what the student already knows. It opens
//   3 days before the lesson starts and closes when the lesson starts.
// - after: 10 specific questions on what the student learned and remembered.
//   It opens when the lesson ends and closes 3 days later.
// The quizzes open and close by the calendar; nobody releases them. A student
// may change answers until the quiz closes, and sees the right answers and the
// score only after it closes, so that answers cannot be passed around.
import { all, get, run, now } from './db.js';
import { quizBank, lessonModules, programme, writtenTasks } from './content.js';
import { zoneOfProgramme } from './tz.js';

export const QUIZ_DAYS = 3;
export const KINDS = ['before', 'after'];
export const SIZE = { before: 3, after: 10 };
const DAY = 864e5;

export const lessonEnd = l => (l.ends_at ? Date.parse(l.ends_at) : l.starts_at ? Date.parse(l.starts_at) + 3 * 36e5 : null);

// A program may change the quiz rules in programme.json, under "quiz"
// (decision of 9 December 2026). In the Plaksha course the quiz before a
// session opens when the previous session ends ("before": "previous-session"),
// and its quiz after a session closes at the next
// session ("after": "next-session-day"), as its course outline sets.
export function rulesOf(l) {
  const g = l && l.group_id ? get('SELECT programme FROM groups WHERE id = ?', l.group_id) : null;
  return (g && programme(g.programme) && programme(g.programme).quiz) || {};
}

// When the quiz after a session closes under "next-session-day": the k-th
// session of a day is due at the start of the first session on the k-th later
// day with sessions. With 1 session a day that is the next session; on a day
// with 2 sessions, the first is due on the next day and the second on the day
// after that. The last test of the course closes 2 days after its session.
function nextSessionDue(l) {
  const g = get('SELECT programme FROM groups WHERE id = ?', l.group_id);
  const tz = zoneOfProgramme(g && g.programme);
  const day = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
  const ls = all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL ORDER BY starts_at', l.group_id);
  const d = day(l.starts_at);
  const k = ls.filter(x => day(x.starts_at) === d).findIndex(x => x.id === l.id) + 1;
  const later = [...new Set(ls.map(x => day(x.starts_at)).filter(x => x > d))];
  const target = later[k - 1];
  const first = target && ls.find(x => day(x.starts_at) === target);
  return first ? Date.parse(first.starts_at) : lessonEnd(l) + 2 * DAY;
}

// When the quiz of a lesson is open, as times in ms; null for a lesson with no
// date, or for a quiz the program does not have.
export function windowOf(l, kind) {
  if (!l || !l.starts_at) return null;
  const rules = rulesOf(l);
  if (kind === 'before') {
    if (rules.before === false) return null;
    const s = Date.parse(l.starts_at);
    // "previous-session": the quiz opens when the group's previous session ends,
    // so that sessions on back-to-back days do not overlap (decision of
    // 9 December 2026). On a day with 2 sessions, the quiz before the second
    // opens together with the quiz before the first, not in the short break
    // between them. The first session's quiz opens 3 days before it.
    if (rules.before === 'previous-session') {
      const tz = zoneOfProgramme((get('SELECT programme FROM groups WHERE id = ?', l.group_id) || {}).programme);
      const day = iso => new Date(iso).toLocaleDateString('en-CA', { timeZone: tz });
      const firstOfDay = all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL ORDER BY starts_at', l.group_id).find(x => day(x.starts_at) === day(l.starts_at)) || l;
      const prev = get('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL AND starts_at < ? ORDER BY starts_at DESC LIMIT 1', l.group_id, firstOfDay.starts_at);
      return { opens: prev ? lessonEnd(prev) : Date.parse(firstOfDay.starts_at) - QUIZ_DAYS * DAY, closes: s };
    }
    return { opens: s - QUIZ_DAYS * DAY, closes: s };
  }
  const e = lessonEnd(l);
  // A close set by the teacher wins (decision of 15 December 2026).
  if (l.after_closes) return { opens: e, closes: Date.parse(l.after_closes) };
  return { opens: e, closes: rules.after === 'next-session-day' ? nextSessionDue(l) : e + QUIZ_DAYS * DAY };
}

// coming, open or closed.
export function quizState(l, kind, t = Date.now()) {
  const w = windowOf(l, kind);
  if (!w) return 'coming';
  return t < w.opens ? 'coming' : t < w.closes ? 'open' : 'closed';
}

// The questions of a lesson's quiz. A lesson of 2 modules takes them in turn
// from each module, so that the quiz keeps its size of 3 or 10 questions.
export function quizItemsFor(progId, modules, kind) {
  const banks = modules.map(n => ({ n, qs: quizBank(progId, n)[kind] }));
  const take = banks.map(() => 0);
  let left = SIZE[kind];
  while (left > 0 && banks.some((b, i) => take[i] < b.qs.length)) {
    banks.forEach((b, i) => { if (left > 0 && take[i] < b.qs.length) { take[i]++; left--; } });
  }
  return banks.flatMap((b, i) => b.qs.slice(0, take[i]).map(q => ({ ...q, kind, label: `Module ${b.n}` })));
}

function insertQuiz(lesson, progId, kind) {
  const items = quizItemsFor(progId, lessonModules(lesson), kind);
  const base = get('SELECT COALESCE(MAX(seq), 0) AS s FROM items WHERE lesson_id = ?', lesson.id).s;
  items.forEach((it, i) => run('INSERT INTO items(lesson_id, seq, label, question, options, correct, kind) VALUES(?, ?, ?, ?, ?, ?, ?)',
    lesson.id, base + i + 1, it.label, it.question, JSON.stringify(it.options), it.correct, kind));
  return items.length;
}

// Gives a lesson the quizzes it lacks. A quiz that has already closed is not
// added afterwards: nobody could take it, and it would count against everyone.
export function ensureLessonQuizzes(lesson, progId, t = Date.now()) {
  let added = 0;
  for (const kind of KINDS) {
    const w = windowOf(lesson, kind);
    if (!w || w.closes <= t) continue;
    if (get('SELECT 1 FROM items WHERE lesson_id = ? AND kind = ? LIMIT 1', lesson.id, kind)) continue;
    added += insertQuiz(lesson, progId, kind);
  }
  return added;
}

// Runs when the server starts and every 10 minutes: a lesson whose end has
// passed is held, the live exercises of the old model go, and each lesson
// gets the quizzes it lacks, for example when new questions were added.
export function syncQuizzes(t = Date.now()) {
  for (const l of all("SELECT * FROM lessons WHERE state != 'ended' AND starts_at IS NOT NULL")) {
    if (lessonEnd(l) < t) run("UPDATE lessons SET state = 'ended' WHERE id = ?", l.id);
  }
  run('DELETE FROM items WHERE kind IS NULL AND lesson_id IN (SELECT l.id FROM lessons l JOIN groups g ON g.id = l.group_id WHERE g.is_demo = 0)');
  let added = 0;
  for (const l of all('SELECT l.*, g.programme FROM lessons l JOIN groups g ON g.id = l.group_id WHERE l.starts_at IS NOT NULL')) added += ensureLessonQuizzes(l, l.programme, t);
  return added;
}

export const quizItems = (lessonId, kind) => all('SELECT * FROM items WHERE lesson_id = ? AND kind = ? ORDER BY seq', lessonId, kind);

// The quizzes of a group that are open now, with the lesson they belong to.
// A test the teacher reopened for one student (owner, 17 December 2026). It
// returns when that student's test closes, if it is still open for them.
export function extendedUntil(userId, lessonId, kind, t = Date.now()) {
  const x = userId && get('SELECT closes_at FROM quiz_extensions WHERE user_id = ? AND lesson_id = ? AND kind = ?', userId, lessonId, kind);
  const ms = x ? Date.parse(x.closes_at) : 0;
  return ms > t ? ms : null;
}

// Whether a test is open for this student: by the calendar or by an extension.
export function openFor(userId, l, kind, t = Date.now()) {
  return quizState(l, kind, t) === 'open' || (quizState(l, kind, t) === 'closed' && Boolean(extendedUntil(userId, l.id, kind, t)));
}

// The open tests of a group, and those reopened for this student.
export function openQuizzesFor(userId, groupId, t = Date.now()) {
  const out = openQuizzes(groupId, t);
  for (const x of all('SELECT x.*, l.number FROM quiz_extensions x JOIN lessons l ON l.id = x.lesson_id WHERE x.user_id = ? AND l.group_id = ? ORDER BY l.number', userId, groupId)) {
    const l = get('SELECT * FROM lessons WHERE id = ?', x.lesson_id);
    if (quizState(l, x.kind, t) !== 'closed' || !extendedUntil(userId, l.id, x.kind, t)) continue;
    const items = quizItems(l.id, x.kind);
    if (items.length) out.push({ lesson: l, kind: x.kind, items, closes: Date.parse(x.closes_at), extended: true });
  }
  return out.sort((a, b) => a.lesson.number - b.lesson.number);
}

export function openQuizzes(groupId, t = Date.now()) {
  const out = [];
  for (const l of all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL ORDER BY number', groupId)) {
    for (const kind of KINDS) {
      if (quizState(l, kind, t) !== 'open') continue;
      const items = quizItems(l.id, kind);
      if (items.length) out.push({ lesson: l, kind, items, closes: windowOf(l, kind).closes });
    }
  }
  return out;
}

// The next quiz to open, for "the next quiz opens on ...".
export function nextQuiz(groupId, t = Date.now()) {
  let best = null;
  for (const l of all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL ORDER BY number', groupId)) {
    for (const kind of KINDS) {
      const w = windowOf(l, kind);
      if (w && w.opens > t && (!best || w.opens < best.opens)) best = { lesson: l, kind, opens: w.opens };
    }
  }
  return best;
}

// Saves a student's answers to an open quiz. Answers to questions of another
// quiz, or of a quiz that is not open, are ignored.
export function saveQuizAnswers(user, lessonId, kind, choices, t = Date.now()) {
  const l = get('SELECT * FROM lessons WHERE id = ? AND group_id = ?', lessonId, user.group_id);
  if (!l || !KINDS.includes(kind) || !openFor(user.id, l, kind, t)) return null;
  let saved = 0;
  const at = new Date(t).toISOString();
  for (const it of quizItems(l.id, kind)) {
    const c = choices[it.id];
    if (!c || !JSON.parse(it.options).some(o => o[0] === c)) continue;
    run(`INSERT INTO answers(item_id, user_id, choice, at) VALUES(?, ?, ?, ?)
         ON CONFLICT(item_id, user_id) DO UPDATE SET choice = excluded.choice, at = excluded.at`, it.id, user.id, c, at);
    saved++;
  }
  return saved;
}

export const myQuizAnswers = (userId, lessonId, kind) => Object.fromEntries(all(
  'SELECT a.item_id, a.choice FROM answers a JOIN items i ON i.id = a.item_id WHERE a.user_id = ? AND i.lesson_id = ? AND i.kind = ?', userId, lessonId, kind).map(r => [r.item_id, r.choice]));

export const KIND_LABEL = { before: 'before the class', after: 'after the class' };

// ---------- the written task (decision of 10 December 2026) ----------
// The test after a session may end with 1 written task, set per session in
// the program's written.json (only Plaksha has them). The student writes the
// answer while the test is open and may change it until it closes; only the
// teacher marks it, as passed or not passed against its pass condition.
export const WRITTEN_MAX = 1500;
export function writtenTaskFor(lesson) {
  if (!lesson || !lesson.group_id) return null;
  const g = get('SELECT programme FROM groups WHERE id = ?', lesson.group_id);
  const w = g && writtenTasks(g.programme);
  const t = w && w.tasks[String(lesson.number)];
  return t ? { ...t, share: w.share } : null;
}
export const myWritten = (userId, lessonId) => get('SELECT * FROM written_answers WHERE user_id = ? AND lesson_id = ?', userId, lessonId) || null;

// null when the test is closed or the session has no written task; false for
// an empty answer, which removes a saved one; true when saved.
export function saveWritten(user, lessonId, text, t = Date.now()) {
  const l = get('SELECT * FROM lessons WHERE id = ? AND group_id = ?', lessonId, user.group_id);
  if (!l || !writtenTaskFor(l) || !openFor(user.id, l, 'after', t)) return null;
  const v = String(text || '').trim().slice(0, WRITTEN_MAX);
  if (!v) { run('DELETE FROM written_answers WHERE user_id = ? AND lesson_id = ?', user.id, l.id); return false; }
  run(`INSERT INTO written_answers(lesson_id, user_id, text, at) VALUES(?, ?, ?, ?)
       ON CONFLICT(lesson_id, user_id) DO UPDATE SET text = excluded.text, at = excluded.at`, l.id, user.id, v, new Date(t).toISOString());
  return true;
}

// The teacher marks an answer once the test has closed, so that the answer
// cannot change after it is marked.
export function markWritten(lessonId, userId, mark, t = Date.now()) {
  const l = get('SELECT * FROM lessons WHERE id = ?', lessonId);
  if (!l || !['pass', 'fail'].includes(mark) || quizState(l, 'after', t) !== 'closed' || extendedUntil(userId, l.id, 'after', t)) return false;
  return run('UPDATE written_answers SET mark = ?, marked_at = ? WHERE lesson_id = ? AND user_id = ?', mark, new Date(t).toISOString(), lessonId, userId).changes > 0;
}
export const writtenAnswersOf = lessonId => all('SELECT * FROM written_answers WHERE lesson_id = ?', lessonId);
