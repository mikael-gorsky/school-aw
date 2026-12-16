// Program content lives in content/<program>/ as plain files, so the teacher
// can review and change it in Git without touching code.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
const cache = new Map();

function readJson(file) {
  if (!cache.has(file)) {
    cache.set(file, fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null);
  }
  return cache.get(file);
}

// A program may name a "base" program whose modules, study pages and quiz
// questions it shares, as the Plaksha course shares those of ASE at HIT
// (decision of 9 December 2026). Its own file holds only what differs.
export function programme(id = 'ase') {
  const own = readJson(path.join(ROOT, id, 'programme.json'));
  if (!own || !own.base) return own;
  const key = `merged:${id}`;
  if (!cache.has(key)) cache.set(key, { ...programme(own.base), ...own, id });
  return cache.get(key);
}
// The word for a meeting of the course (decision of 13 December 2026): Plaksha
// says "session", as its course outline does, and every other program "class".
// The site never says "lesson". The code keeps "lesson" for its own names.
export function words(id) {
  const one = (programme(id || 'ase') || {}).unit || 'class';
  const many = one === 'class' ? 'classes' : one + 's';
  const cap = t => t[0].toUpperCase() + t.slice(1);
  return { one, many, One: cap(one), Many: cap(many), abbr: one[0].toUpperCase() };
}
// The folder a program reads a content file from: its own, or its base's.
function dirFor(id, file) {
  const own = path.join(ROOT, id, file);
  if (fs.existsSync(own)) return own;
  const p = readJson(path.join(ROOT, id, 'programme.json'));
  return p && p.base ? path.join(ROOT, p.base, file) : own;
}
// The programs on the site: every folder of content/ with a programme.json.
export const programmeIds = () => fs.readdirSync(ROOT).filter(d => fs.existsSync(path.join(ROOT, d, 'programme.json')));

// A program without a final exam sets "exam": false. Its students and the
// teacher then never see Exam finale or readiness for an exam
// (decision of 31 October 2026: ASE is graded without an exam).
export function hasExam(id = 'ase') {
  const p = programme(id);
  return Boolean(p) && p.exam !== false;
}

export function moduleContent(id, n) {
  return readJson(dirFor(id, `module-${String(n).padStart(2, '0')}.json`));
}

// The quiz questions of a module: 3 general questions for the quiz before the
// lesson and 10 specific ones for the quiz after it (decision of 9 December 2026).
export function quizBank(id, moduleNo) {
  const q = readJson(dirFor(id, path.join('quiz', `module-${String(moduleNo).padStart(2, '0')}.json`)));
  return { before: (q && q.before) || [], after: (q && q.after) || [] };
}

export function rulesText(id = 'ase') {
  const f = dirFor(id, 'rules.md');
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : '';
}

export function moduleTitle(id, n) {
  const p = programme(id);
  const m = p && p.modules.find(x => x.n === n);
  return m ? m.title : `Module ${n}`;
}

export function lessonModules(l) {
  try { const m = l.modules ? JSON.parse(l.modules) : null; if (Array.isArray(m)) return m; } catch { /* fall back */ }
  return [l.module];
}

// A lesson covers 1 or more modules, chosen by the teacher when the lesson is
// added: how modules are grouped into lessons is a decision for each semester,
// not part of the program (decision of 31 October 2026).
export function lessonTitle(id, l) {
  // A program whose sessions have names of their own, such as Plaksha's, shows
  // only the name (decision of 9 December 2026).
  const p = programme(id);
  if (p && p.lessonTitle === 'note' && l.note) return l.note;
  return [l.note, ...lessonModules(l).map(n => moduleTitle(id, n))].filter(Boolean).join(' · ');
}
export const lessonModulesLabel = l => { const ms = lessonModules(l); return !ms.length ? 'no module' : ms.length > 1 ? `modules ${ms.slice(0, -1).join(', ')} and ${ms[ms.length - 1]}` : `module ${ms[0]}`; };

export function partOf(id, n) {
  const p = programme(id);
  return p ? p.parts.find(x => n >= x.from && n <= x.to) : null;
}

// Modules that have a study page with practice exercises.
export function modulesWithContent(id) {
  const p = programme(id);
  return p ? p.modules.filter(m => moduleContent(id, m.n)).map(m => m.n) : [];
}

// The onboarding questionnaire, the same for every program (decision of
// 9 December 2026).
export const questionnaire = () => readJson(path.join(ROOT, 'onboarding.json'));

// The written task of the test after each session, by session number
// (decision of 10 December 2026; only the Plaksha course has them). Each task
// is a written exercise of a study page, whose model answer the teacher sees
// when marking; a program's own wording may replace the exercise's. The
// program's own file only: a written task is never inherited from a base.
export function writtenTasks(id) {
  const w = readJson(path.join(ROOT, id, 'written.json'));
  if (!w) return null;
  const key = `written:${id}`;
  if (!cache.has(key)) {
    const tasks = {};
    for (const [n, t] of Object.entries(w.tasks)) {
      const ex = ((moduleContent(id, t.module) || {}).practice || []).find(p => p.id === t.exercise) || {};
      // A task written for the test carries its own guide for the teacher (16 December 2026).
      tasks[n] = { module: t.module, exercise: t.exercise, task: t.task || ex.question, pass: t.pass, model: t.model || ex.model || '', own: Boolean(t.model) };
    }
    cache.set(key, { share: w.share, tasks });
  }
  return cache.get(key);
}
