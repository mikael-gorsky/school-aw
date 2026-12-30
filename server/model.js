// Queries and figures shared by the student and teacher pages.
import { all, get, run, now, log, voterKey } from './db.js';
import { programme, moduleContent, modulesWithContent, partOf, words } from './content.js';
import { ensureLessonQuizzes, quizState, KINDS, writtenTaskFor } from './quiz.js';

export const MIN_GROUP = 5; // ratings are shown only from 5 or more answers (decision of 29 October 2026)

export const avg = a => { const v = a.filter(x => x != null && !Number.isNaN(x)); return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null; };
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : null);

// ---------- groups and members ----------
export const groupById = id => get('SELECT * FROM groups WHERE id = ?', id);
export const groupsAll = () => all('SELECT * FROM groups ORDER BY is_demo, institution, code');
export function members(groupId) {
  return all("SELECT * FROM users WHERE group_id = ? AND role IN ('student','demo','sample') ORDER BY email", groupId);
}
export function permittedOf(groupId) {
  return all(`SELECT p.email, p.added_at, u.id AS user_id, COALESCE(u.first_name, p.first_name) AS first_name, COALESCE(u.last_name, p.last_name) AS last_name, u.registered_at, u.last_seen
              FROM permitted p LEFT JOIN users u ON u.email = p.email WHERE p.group_id = ? ORDER BY p.email`, groupId);
}
export function instShort(name) {
  if (/holon institute of technology/i.test(name)) return 'HIT';
  return name;
}
export function groupLabel(g) {
  return g ? `${instShort(g.institution)} · group ${g.code}` : '';
}

// ---------- lessons and their quizzes ----------
export const lessonsOf = groupId => all('SELECT * FROM lessons WHERE group_id = ? ORDER BY number', groupId);
export const itemsOf = lessonId => all('SELECT * FROM items WHERE lesson_id = ? ORDER BY seq', lessonId);
// The lesson in progress by the calendar, if any. Nobody starts a lesson on the
// site since 9 December 2026: the quizzes open and close by the calendar.
export const liveLesson = groupId => get(`SELECT * FROM lessons WHERE group_id = ? AND starts_at <= ?
  AND COALESCE(ends_at, starts_at) > ? ORDER BY number DESC LIMIT 1`, groupId, now(), now());
// A planned lesson whose day has passed is not the next one, even if the
// teacher never ran it on the site (decision of 1 November 2026).
export const nextLesson = groupId => get(`SELECT * FROM lessons WHERE group_id = ? AND state != 'ended'
  AND (starts_at IS NULL OR COALESCE(ends_at, substr(starts_at, 1, 10) || 'T23:59:59.999Z') >= ?) ORDER BY number LIMIT 1`, groupId, now());
export const lastEnded = groupId => get("SELECT * FROM lessons WHERE group_id = ? AND state = 'ended' ORDER BY number DESC LIMIT 1", groupId);

// A lesson covers the modules the teacher chose. Its quizzes come from the
// question banks of those modules (decision of 9 December 2026).
export function addLesson(groupId, number, modules, startsAt, zoomUrl, extra = {}) {
  const g = groupById(groupId);
  run('INSERT INTO lessons(group_id, number, module, modules, starts_at, zoom_url, ends_at, note, room) VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)', groupId, number, modules[0] || 0, JSON.stringify(modules), startsAt || null, zoomUrl || null, extra.endsAt || null, extra.note || null, extra.room || null);
  const lesson = get('SELECT * FROM lessons WHERE group_id = ? AND number = ?', groupId, number);
  ensureLessonQuizzes(lesson, g.programme);
  return lesson;
}

export function answerCounts(itemId) {
  const rows = all('SELECT choice, COUNT(*) AS n FROM answers WHERE item_id = ? GROUP BY choice', itemId);
  const m = {}; rows.forEach(r => { m[r.choice] = r.n; });
  return m;
}

// ---------- the quiz figures of a group ----------
// For each member and each lesson with a closed quiz: questions asked, answered
// and correct, before and after the lesson. Only closed quizzes count, since a
// student may still be answering an open one and sees no score until it closes.
export function groupMatrix(groupId, t = Date.now()) {
  const all_ = all('SELECT * FROM lessons WHERE group_id = ? ORDER BY number', groupId);
  const items = all(`SELECT i.* FROM items i JOIN lessons l ON l.id = i.lesson_id WHERE l.group_id = ? AND i.kind IS NOT NULL`, groupId);
  const answers = all(`SELECT a.* FROM answers a JOIN items i ON i.id = a.item_id JOIN lessons l ON l.id = i.lesson_id
                       WHERE l.group_id = ? AND i.kind IS NOT NULL`, groupId);
  const L = [];
  for (const l of all_) {
    const k = {};
    for (const kind of KINDS) {
      const its = items.filter(i => i.lesson_id === l.id && i.kind === kind);
      const closed = its.length > 0 && quizState(l, kind, t) === 'closed';
      k[kind] = { n: closed ? its.length : 0, scored: closed ? its.filter(i => i.correct).length : 0, ids: new Set(closed ? its.map(i => i.id) : []) };
    }
    // Only the quiz after a lesson counts towards engagement; the quiz before it
    // is never part of any grade (decision of 9 December 2026). A lesson whose
    // only closed quiz is the one before it still shows its before score.
    const opened = k.after.n;
    // The share of the test that its written task carries, once the test has
    // closed (decision of 10 December 2026: 30% at Plaksha).
    const task = k.after.n ? writtenTaskFor(l) : null;
    if (k.before.n || k.after.n) L.push({ ...l, kinds: k, opened, scored: k.after.scored, written: task ? task.share : 0 });
  }
  const itemById = new Map(items.map(i => [i.id, i]));
  const people = members(groupId);
  const blank = () => ({ answered: 0, correct: 0, before: { answered: 0, correct: 0 }, after: { answered: 0, correct: 0 } });
  const per = new Map(people.map(p => [p.id, L.map(blank)]));
  // A test reopened for one student (decision of 17 December 2026) is still
  // open for that student: like any open test, it shows no score and counts in
  // no score or average until the extension closes, so a live score cannot
  // guide answers. The number of questions answered still shows.
  const ext = new Set(all(`SELECT x.* FROM quiz_extensions x JOIN lessons l ON l.id = x.lesson_id
                           WHERE l.group_id = ?`, groupId).filter(x => Date.parse(x.closes_at) > t).map(x => `${x.user_id}:${x.lesson_id}:${x.kind}`));
  for (const x of ext) {
    const [u, lid, kind] = x.split(':');
    const li = L.findIndex(l => l.id === Number(lid));
    if (li >= 0 && per.has(Number(u))) per.get(Number(u))[li][`${kind}Pending`] = true;
  }
  for (const w of all('SELECT w.* FROM written_answers w JOIN lessons l ON l.id = w.lesson_id WHERE l.group_id = ?', groupId)) {
    if (ext.has(`${w.user_id}:${w.lesson_id}:after`)) continue;
    const li = L.findIndex(l => l.id === w.lesson_id);
    if (li >= 0 && L[li].written && per.has(w.user_id)) per.get(w.user_id)[li].written = { mark: w.mark };
  }
  for (const a of answers) {
    const it = itemById.get(a.item_id);
    if (!it || !per.has(a.user_id)) continue;
    const li = L.findIndex(l => l.id === it.lesson_id);
    if (li < 0 || !L[li].kinds[it.kind].ids.has(it.id)) continue;
    const cell = per.get(a.user_id)[li];
    // A reopened test counts its answers but not whether they are right.
    const ok = it.correct && a.choice === it.correct && !ext.has(`${a.user_id}:${it.lesson_id}:${it.kind}`);
    cell[it.kind].answered++;
    if (ok) cell[it.kind].correct++;
    if (it.kind === 'after') { cell.answered++; if (ok) cell.correct++; }
  }
  return { lessons: L, people, per };
}

// A student's figures. "eng" is the share of the questions of the quizzes
// after the lessons that were answered; "scores"
// and "score" are for the quizzes after the lessons, and "beforeScores" and
// "beforeScore" for the quizzes before them.
// The score of a test after a session. With a written task (decision of
// 10 December 2026) the multiple-choice questions carry 70% and the task 30%:
// passed counts in full, not passed or not answered as nothing. Until the
// teacher has marked an answer, the score is that of the multiple-choice
// questions alone, and it changes once the task is marked.
export function afterScore(l, cell) {
  const mc = l.kinds.after.scored && cell ? pct(cell.after.correct, l.kinds.after.scored) : null;
  if (!l.written || mc == null) return mc;
  const w = !cell.written ? 0 : cell.written.mark === 'pass' ? 100 : cell.written.mark === 'fail' ? 0 : null;
  return w == null ? mc : Math.round((1 - l.written) * mc + l.written * w);
}

export function personLive(matrix, userId) {
  // Someone outside the members, such as the teacher viewing as a new student
  // (decision of 15 December 2026), has blank figures for every lesson.
  const cells = matrix.per.get(userId) || matrix.lessons.map(() => ({ answered: 0, correct: 0, before: { answered: 0, correct: 0 }, after: { answered: 0, correct: 0 } }));
  const opened = matrix.lessons.reduce((s, l) => s + l.opened, 0);
  const answered = cells.reduce((s, c) => s + c.answered, 0);
  const kindScores = kind => matrix.lessons.map((l, i) => (cells[i] && cells[i][`${kind}Pending`] ? null : kind === 'after' ? afterScore(l, cells[i]) : l.kinds[kind].scored && cells[i] ? pct(cells[i][kind].correct, l.kinds[kind].scored) : null));
  const kindTotal = kind => pct(cells.reduce((s, c) => s + c[kind].correct, 0), matrix.lessons.reduce((s, l) => s + l.kinds[kind].scored, 0));
  // With written tasks, the score over all tests is the average of the tests.
  const afterTotal = () => {
    if (!matrix.lessons.some(l => l.written)) return kindTotal('after');
    const v = kindScores('after').filter(x => x != null);
    return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
  };
  return { cells, opened, answered, eng: pct(answered, opened), scores: kindScores('after'), score: afterTotal(), beforeScores: kindScores('before'), beforeScore: kindTotal('before') };
}

export function groupLessonAverages(matrix) {
  return matrix.lessons.map((l, i) => {
    const kindAvg = kind => {
      const vals = matrix.people.map(p => {
        const cell = matrix.per.get(p.id)[i], c = cell[kind];
        if (cell[`${kind}Pending`]) return null;
        if (kind === 'after' && l.written) return c.answered || cell.written ? afterScore(l, cell) : null;
        return c.answered && l.kinds[kind].scored ? pct(c.correct, l.kinds[kind].scored) : null;
      });
      return avg(vals) == null ? null : Math.round(avg(vals));
    };
    const answered = matrix.people.map(p => matrix.per.get(p.id)[i].answered);
    const active = matrix.people.length;
    return {
      score: kindAvg('after'), beforeScore: kindAvg('before'),
      answeredRate: l.opened && active ? Math.round((answered.reduce((s, x) => s + x, 0) / (l.opened * active)) * 100) : null,
      avgAnswered: active ? answered.reduce((s, x) => s + x, 0) / active : 0,
    };
  });
}

export function practiceOf(userId, progId) {
  const rows = all('SELECT * FROM practice WHERE user_id = ?', userId);
  const out = {};
  for (const n of modulesWithContent(progId)) {
    const mc = moduleContent(progId, n);
    const ex = mc.practice || [];
    const mine = rows.filter(r => r.module === n);
    const choice = ex.filter(e => e.kind === 'choice');
    const answeredChoice = mine.filter(r => choice.some(c => c.id === r.exercise));
    const correct = answeredChoice.filter(r => r.correct === 1).length;
    out[n] = {
      total: ex.length,
      done: mine.length,
      studied: ex.length > 0 && mine.length >= ex.length,
      accuracy: answeredChoice.length ? pct(correct, answeredChoice.length) : null,
      answers: Object.fromEntries(mine.map(r => [r.exercise, r])),
    };
  }
  return out;
}

export function savePractice(userId, progId, n, exerciseId, answer) {
  const mc = moduleContent(progId, n);
  const ex = mc && mc.practice.find(e => e.id === exerciseId);
  if (!ex) return null;
  let correct = null;
  if (ex.kind === 'choice') {
    if (!ex.options.some(o => o[0] === answer)) return null;
    correct = answer === ex.correct ? 1 : 0;
  } else {
    answer = String(answer || '').slice(0, 4000);
  }
  run(`INSERT INTO practice(user_id, module, exercise, answer, correct, at) VALUES(?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, module, exercise) DO UPDATE SET answer = excluded.answer, correct = excluded.correct, at = excluded.at`,
    userId, n, exerciseId, answer, correct, now());
  return correct;
}

export function partAccuracy(prac, progId) {
  const parts = {};
  for (const [n, s] of Object.entries(prac)) {
    const p = partOf(progId, Number(n));
    if (!p || s.accuracy == null) continue;
    (parts[p.n] = parts[p.n] || []).push(s.accuracy);
  }
  return Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, Math.round(avg(v))]));
}

// Whether a student can no longer submit a project: the teacher closed it for
// the group, and the student has no more time (decision of 30 December 2026).
export function submissionsClosed(userId, groupId, kind, t = Date.now()) {
  const c = get('SELECT closes_at FROM project_closings WHERE group_id = ? AND kind = ?', groupId, kind);
  if (!c || t < Date.parse(c.closes_at)) return false;
  const x = get('SELECT closes_at FROM project_extensions WHERE user_id = ? AND kind = ?', userId, kind);
  return !(x && t < Date.parse(x.closes_at));
}

// ---------- projects ----------
// The projects of a program, in the order of programme.json: ASE at HIT has
// 2, the Plaksha course only the Tribunal (decision of 9 December 2026).
export const projectKinds = progId => ((programme(progId) || {}).projects || []).map(p => p.kind).filter(k => k === 'own' || k === 'tribunal');
// The project the flags of @analyst look at.
export const mainKind = progId => (projectKinds(progId).includes('own') ? 'own' : projectKinds(progId)[0] || 'own');
export function projectsOf(userId) {
  const out = {};
  for (const kind of ['own', 'tribunal']) {
    const p = get('SELECT * FROM projects WHERE user_id = ? AND kind = ?', userId, kind);
    const checks = p ? all('SELECT * FROM checks WHERE project_id = ? ORDER BY at DESC', p.id) : [];
    out[kind] = { project: p || null, last: checks[0] || null, history: checks.slice(1, 6) };
  }
  return out;
}
export function projectState(pr) {
  if (!pr.project) return 'none';
  if (!pr.last) return 'submitted';
  if (pr.last.failed) return 'failed';
  if (pr.last.warnings) return 'warning';
  return 'passed';
}

// ---------- readiness for the exam (draft conditions, specification 4.6) ----------
export function readiness(user, ctx) {
  const g = groupById(user.group_id);
  const prog = g.programme;
  const taughtModules = [...new Set(all("SELECT module FROM lessons WHERE group_id = ? AND state = 'ended'", g.id).map(r => r.module))];
  const withPage = taughtModules.filter(n => moduleContent(prog, n));
  const prac = ctx.prac || practiceOf(user.id, prog);
  const studied = withPage.filter(n => prac[n] && prac[n].studied).length;
  const live = ctx.live;
  const parts = partAccuracy(prac, prog);
  const partVals = Object.values(parts);
  const projs = ctx.projects || projectsOf(user.id);
  const own = projectState(projs.own), trib = projectState(projs.tribunal);
  const conds = [
    { title: 'Study the modules taught so far', state: !withPage.length ? 'none' : studied === withPage.length ? 'ok' : 'warn', text: withPage.length ? `${studied} of ${withPage.length} studied` : 'no study pages for the modules taught yet' },
    { title: `Answer at least 80% of the quizzes after the ${words(prog).many}`, state: live.eng == null ? 'none' : live.eng >= 80 ? 'ok' : 'bad', text: live.eng == null ? 'no quiz has closed yet' : `${live.eng}% answered` },
    { title: 'Reach 70% in practice for each part', state: !partVals.length ? 'none' : partVals.every(v => v >= 70) ? 'ok' : 'warn', text: partVals.length ? Object.entries(parts).map(([k, v]) => `part ${k}: ${v}%`).join(', ') : 'no practice yet' },
    { title: 'Own project passes every check', state: own === 'passed' ? 'ok' : own === 'none' ? 'none' : 'bad', text: { passed: 'every check passed', none: 'not submitted', submitted: 'not checked yet', failed: `${projs.own.last ? projs.own.last.failed : 0} check failed`, warning: `${projs.own.last ? projs.own.last.warnings : 0} warning` }[own] },
    { title: 'Tribunal submitted and passes every check', state: trib === 'passed' ? 'ok' : trib === 'none' ? 'none' : 'bad', text: { passed: 'every check passed', none: 'not submitted', submitted: 'not checked yet', failed: `${projs.tribunal.last ? projs.tribunal.last.failed : 0} check failed`, warning: `${projs.tribunal.last ? projs.tribunal.last.warnings : 0} warning` }[trib] },
    { title: 'Take at least 1 practice exam', state: 'none', text: 'practice exams open later' },
  ];
  return { conds, met: conds.filter(c => c.state === 'ok').length };
}

// ---------- ratings ----------
export function ratingsByLesson(groupId) {
  return all(`SELECT l.id, l.number, l.module, l.modules, COUNT(r.id) AS n, AVG(r.rating) AS avg
              FROM lessons l LEFT JOIN lesson_ratings r ON r.lesson_id = l.id
              WHERE l.group_id = ? AND l.state = 'ended' GROUP BY l.id ORDER BY l.number`, groupId);
}
export function myLessonRating(userId, lessonId) {
  return get('SELECT * FROM lesson_ratings WHERE lesson_id = ? AND voter = ?', lessonId, voterKey(userId, `lesson:${lessonId}`));
}
// The lesson a student can rate now: the latest lesson ended in the last 7 days.
export function lessonToRate(user) {
  const l = lastEnded(user.group_id);
  if (!l) return null;
  return { lesson: l, mine: myLessonRating(user.id, l.id) };
}
export function saveLessonRating(user, lessonId, rating, helped, blocked, comment) {
  const l = get('SELECT * FROM lessons WHERE id = ? AND group_id = ?', lessonId, user.group_id);
  if (!l || l.state !== 'ended') return false;
  const r = Number(rating);
  if (!(r >= 1 && r <= 5)) return false;
  run(`INSERT INTO lesson_ratings(lesson_id, voter, user_id, rating, helped, blocked, comment, at) VALUES(?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(lesson_id, voter) DO UPDATE SET user_id = excluded.user_id, rating = excluded.rating, helped = excluded.helped, blocked = excluded.blocked, comment = excluded.comment, at = excluded.at`,
    lessonId, voterKey(user.id, `lesson:${lessonId}`), user.id, r, JSON.stringify(helped || []), JSON.stringify(blocked || []), (comment || '').slice(0, 1000) || null, now());
  return true;
}
export function saveModuleRating(user, n, clarity) {
  const c = Number(clarity);
  if (!(c >= 1 && c <= 5)) return false;
  run(`INSERT INTO module_ratings(group_id, module, voter, user_id, clarity, at) VALUES(?, ?, ?, ?, ?, ?)
       ON CONFLICT(group_id, module, voter) DO UPDATE SET user_id = excluded.user_id, clarity = excluded.clarity, at = excluded.at`,
    user.group_id, n, voterKey(user.id, `module:${n}`), user.id, c, now());
  return true;
}
export function myModuleRating(user, n) {
  return get('SELECT clarity FROM module_ratings WHERE group_id = ? AND module = ? AND voter = ?', user.group_id, n, voterKey(user.id, `module:${n}`));
}
export const openSurvey = groupId => get("SELECT * FROM surveys WHERE group_id = ? AND state = 'open' ORDER BY id DESC LIMIT 1", groupId);
export function mySurveyAnswer(user, surveyId) {
  return get('SELECT id FROM survey_answers WHERE survey_id = ? AND voter = ?', surveyId, voterKey(user.id, `survey:${surveyId}`));
}
export const DIMENSIONS = [
  ['clarity', 'Clarity'], ['pace', 'Pace'], ['usefulness', 'Usefulness for work'],
  ['interest', 'Interest'], ['support', 'Support from agents'], ['workload', 'Manageable workload'],
];
export function saveSurvey(user, surveyId, f) {
  const s = get("SELECT * FROM surveys WHERE id = ? AND group_id = ? AND state = 'open'", surveyId, user.group_id);
  if (!s) return false;
  const v = k => { const x = Number(f[k]); return x >= 1 && x <= 5 ? x : null; };
  const rec = Number(f.recommend); const recommend = rec >= 0 && rec <= 10 && f.recommend !== '' ? rec : null;
  run(`INSERT INTO survey_answers(survey_id, voter, user_id, overall, clarity, pace, usefulness, interest, support, workload, recommend, at)
       VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(survey_id, voter) DO NOTHING`,
    surveyId, voterKey(user.id, `survey:${surveyId}`), user.id, v('overall'), v('clarity'), v('pace'), v('usefulness'), v('interest'), v('support'), v('workload'), recommend, now());
  return true;
}

function pearson(xs, ys) {
  const pairs = xs.map((x, i) => [x, ys[i]]).filter(p => p[0] != null && p[1] != null);
  if (pairs.length < 3) return null;
  const mx = avg(pairs.map(p => p[0])), my = avg(pairs.map(p => p[1]));
  let sxy = 0, sxx = 0, syy = 0;
  for (const [x, y] of pairs) { sxy += (x - mx) * (y - my); sxx += (x - mx) ** 2; syy += (y - my) ** 2; }
  return sxx && syy ? sxy / Math.sqrt(sxx * syy) : null;
}

// The teacher's satisfaction report. Every figure that comes from ratings is
// shown only when it rests on 5 or more answers.
export function satisfaction(groupId) {
  const size = members(groupId).length;
  const lessons = ratingsByLesson(groupId).map(r => ({ ...r, shown: r.n >= MIN_GROUP, avg: r.n >= MIN_GROUP ? r.avg : null, rate: size ? Math.round((r.n / size) * 100) : null }));
  const shown = lessons.filter(l => l.shown);
  const avgRating = shown.length ? avg(shown.map(l => l.avg)) : null;
  const half = Math.ceil(shown.length / 2);
  const first = shown.length >= 2 ? avg(shown.slice(0, half).map(l => l.avg)) : null;
  const last = shown.length >= 2 ? avg(shown.slice(half).map(l => l.avg)) : null;
  const totalRatings = lessons.reduce((s, l) => s + l.n, 0);
  const possible = lessons.length * size;

  const all_ = all(`SELECT r.helped, r.blocked, r.comment, l.number FROM lesson_ratings r JOIN lessons l ON l.id = r.lesson_id WHERE l.group_id = ?`, groupId);
  const tally = key => { const m = {}; all_.forEach(r => JSON.parse(r[key] || '[]').forEach(t => { m[t] = (m[t] || 0) + 1; })); return Object.entries(m).sort((a, b) => b[1] - a[1]); };
  const comments = all_.filter(r => r.comment).map(r => ({ text: r.comment, lesson: r.number }));

  const surveys = all('SELECT * FROM surveys WHERE group_id = ? ORDER BY id', groupId).map(s => {
    const ans = all('SELECT * FROM survey_answers WHERE survey_id = ?', s.id);
    return { ...s, n: ans.length, ans };
  });
  const latest = [...surveys].reverse().find(s => s.n >= MIN_GROUP) || null;
  const earlier = latest ? [...surveys].reverse().find(s => s.id < latest.id && s.n >= MIN_GROUP) || null : null;
  let dims = null, recommend = null;
  if (latest) {
    dims = DIMENSIONS.map(([k, label]) => {
      const vals = latest.ans.map(a => a[k]);
      return {
        key: k, label,
        v: avg(vals),
        prev: earlier ? avg(earlier.ans.map(a => a[k])) : null,
        imp: pearson(vals, latest.ans.map(a => a.overall)),
      };
    });
    const recs = latest.ans.map(a => a.recommend).filter(x => x != null);
    if (recs.length >= MIN_GROUP) {
      const dist = Array.from({ length: 11 }, (_, i) => recs.filter(x => x === i).length);
      const prom = recs.filter(x => x >= 9).length, det = recs.filter(x => x <= 6).length;
      recommend = { n: recs.length, dist, score: Math.round(((prom - det) / recs.length) * 100), prom: pct(prom, recs.length), det: pct(det, recs.length) };
    }
  }
  const modules = all(`SELECT module, COUNT(*) AS n, AVG(clarity) AS avg FROM module_ratings WHERE group_id = ? GROUP BY module ORDER BY module`, groupId)
    .map(m => ({ ...m, avg: m.n >= MIN_GROUP ? m.avg : null }));
  return {
    size, lessons, avgRating, first, last, totalRatings,
    responseRate: possible ? Math.round((totalRatings / possible) * 100) : null,
    index: avgRating == null ? null : Math.round(((avgRating - 1) / 4) * 100),
    helped: totalRatings >= MIN_GROUP ? tally('helped') : [],
    blocked: totalRatings >= MIN_GROUP ? tally('blocked') : [],
    comments: comments.length >= MIN_GROUP ? comments : [],
    commentCount: comments.length,
    surveys, latest, earlier, dims, recommend, modules,
  };
}

// ---------- flags from the analyst ----------
// The trend compares the share of exercises answered in the first 3 and the
// last 3 lessons that have ended. A running lesson is left out, because its
// exercises are not all open yet.
export function trendOf(live, lessons) {
  const r = live.cells.map((c, i) => (lessons[i] && lessons[i].state === 'ended' && lessons[i].opened ? c.answered / lessons[i].opened : null)).filter(v => v != null);
  if (r.length < 6) return 'flat';
  const a = avg(r.slice(0, 3)), b = avg(r.slice(-3));
  return b - a > 0.2 ? 'up' : a - b > 0.2 ? 'down' : 'flat';
}

export function flagFor(person, live, prac, projs, lessons, main = 'own', w = words('ase')) {
  const held = lessons.filter(l => l.state === 'ended').length;
  if (held >= 2 && live.eng != null && live.eng < 60) return `Answers fewer than 60% of the quizzes after the ${w.many}`;
  if (trendOf(live, lessons) === 'down' && projectState(projs[main]) !== 'passed') return `Engagement falling and ${main === 'own' ? 'individual project' : 'Tribunal'} not passing`;
  const studied = Object.values(prac).filter(p => p.studied).length;
  if (held >= 6 && projectState(projs[main]) === 'none' && studied === 0) return 'No project submitted and no module studied';
  return '';
}

// One row per member for the teacher's class progress page.
export function classRows(groupId) {
  const g = groupById(groupId);
  const m = groupMatrix(groupId);
  const held = m.lessons.filter(l => l.state === 'ended').length;
  const rows = m.people.map(p => {
    const live = personLive(m, p.id);
    const prac = practiceOf(p.id, g.programme);
    const projs = projectsOf(p.id);
    const ready = readiness(p, { live, prac, projects: projs });
    const studied = Object.values(prac).filter(x => x.studied).length;
    return {
      user: p, live, prac, projs, ready, studied,
      practice: avg(Object.values(prac).map(x => x.accuracy)),
      own: projectState(projs.own), trib: projectState(projs.tribunal),
      trend: trendOf(live, m.lessons),
      flag: flagFor(p, live, prac, projs, m.lessons, mainKind(g.programme), words(g.programme)),
    };
  });
  const notRegistered = all(`SELECT p.email, p.first_name, p.last_name FROM permitted p LEFT JOIN users u ON u.email = p.email WHERE p.group_id = ? AND u.id IS NULL ORDER BY p.email`, groupId);
  return { group: g, matrix: m, rows, notRegistered, held };
}

// ---------- a student's own data ----------
// Everything the site keeps about one student, for "Download my data" on
// My account: the student may keep it before the group's data is deleted
// (decision of 20 November 2026). Ratings carry no user id, so they are found
// by the student's own one-way keys.
export function myData(user) {
  const g = user.group_id ? groupById(user.group_id) : null;
  const parse = s => { try { return JSON.parse(s); } catch { return s; } };
  const lessons = g ? lessonsOf(g.id) : [];
  const lessonRatings = lessons.map(l => {
    const r = get('SELECT rating, helped, blocked, comment, at FROM lesson_ratings WHERE lesson_id = ? AND voter = ?', l.id, voterKey(user.id, `lesson:${l.id}`));
    return r && { lesson: l.number, rating: r.rating, helped: parse(r.helped), blocked: parse(r.blocked), comment: r.comment, at: r.at };
  }).filter(Boolean);
  const moduleRatings = g ? (programme(g.programme)?.modules || []).map(m => {
    const r = get('SELECT clarity, at FROM module_ratings WHERE group_id = ? AND module = ? AND voter = ?', g.id, m.n, voterKey(user.id, `module:${m.n}`));
    return r && { module: m.n, clarity: r.clarity, at: r.at };
  }).filter(Boolean) : [];
  const surveys = g ? all('SELECT id, label FROM surveys WHERE group_id = ? ORDER BY id', g.id).map(s => {
    const r = get('SELECT overall, clarity, pace, usefulness, interest, support, workload, recommend, at FROM survey_answers WHERE survey_id = ? AND voter = ?', s.id, voterKey(user.id, `survey:${s.id}`));
    return r && { survey: s.label, ...r };
  }).filter(Boolean) : [];
  return {
    downloaded: now(),
    site: 'The Agentic Work',
    you: { email: user.email, first_name: user.first_name, last_name: user.last_name, comment: user.comment, registered: user.registered_at, last_seen: user.last_seen },
    group: g && { institution: g.institution, group: g.code, program: g.programme },
    lesson_answers: all(`SELECT l.number AS lesson, i.kind AS quiz, i.label, i.question, a.choice AS your_answer, i.correct, a.at
      FROM answers a JOIN items i ON i.id = a.item_id JOIN lessons l ON l.id = i.lesson_id WHERE a.user_id = ? ORDER BY l.number, i.seq`, user.id),
    practice: all('SELECT module, exercise, answer, correct, at FROM practice WHERE user_id = ? ORDER BY module, exercise', user.id),
    written_tasks: all('SELECT l.number AS session, w.text AS your_answer, w.mark, w.at FROM written_answers w JOIN lessons l ON l.id = w.lesson_id WHERE w.user_id = ? ORDER BY l.number', user.id),
    projects: all('SELECT id, kind, repo, submitted_at FROM projects WHERE user_id = ? ORDER BY kind', user.id).map(p => ({
      kind: p.kind, repository: p.repo, submitted: p.submitted_at,
      checks: all('SELECT at, passed, warnings, failed, results, feedback FROM checks WHERE project_id = ? ORDER BY at', p.id).map(c => ({ ...c, results: parse(c.results) })),
    })),
    lesson_ratings: lessonRatings,
    module_ratings: moduleRatings,
    survey_answers: surveys,
    file_downloads: all('SELECT f.name, d.at FROM downloads d JOIN files f ON f.id = d.file_id WHERE d.user_id = ? ORDER BY d.at', user.id),
    onboarding_answers: (r => (r ? { ...JSON.parse(r.answers), at: r.at } : null))(get('SELECT answers, at FROM onboarding WHERE user_id = ?', user.id)),
    messages: all('SELECT topic, body, at FROM messages WHERE email = ? ORDER BY at', user.email),
  };
}
