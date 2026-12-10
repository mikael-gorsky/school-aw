// The AI uses of the site, the model each one runs on, and a record of every
// call (decisions of 10 December 2026). The teacher picks a model per use on
// the AI models page, only among models the benchmark has tested; the
// default is the model in config.js. Each call is recorded with its use,
// model, cost, time and, when a student asked, the student, so the page can
// show the work of the last 30 days and how many students used each AI.
import { all, get, run, now, setting, setSetting } from './db.js';
import { config } from './config.js';
import { chat } from './openrouter.js';
import { recordCost } from './spend.js';

export const USES = [
  { key: 'helper', label: 'Teaching Assistant', conf: 'helperModel' },
  { key: 'tutor', label: '@tutor', conf: 'tutorModel' },
  { key: 'search', label: 'Search words for the textbook', conf: 'searchModel' },
  { key: 'themes', label: 'Themes of comments', conf: 'tutorModel' },
  { key: 'files', label: 'Descriptions of files', conf: 'filesModel' },
];
const useOf = key => USES.find(u => u.key === key);

export const modelFor = key => setting(`model:${key}`, '') || config[useOf(key).conf];
export const modelSince = key => setting(`model_since:${key}`, '') || '2026-12-10T00:00:00.000Z';
export function setModel(key, model) {
  if (!useOf(key)) return false;
  setSetting(`model:${key}`, model);
  setSetting(`model_since:${key}`, now());
  return true;
}

// A call to the model of a use; the cost and the record are kept even when
// the answer is not used.
export async function callAi(key, opts, userId = null) {
  const model = modelFor(key);
  const started = Date.now();
  try {
    const r = await chat({ key: config.openrouterKey, model, ...opts });
    recordCost(r.cost);
    run('INSERT INTO ai_calls(use, model, cost, ms, ok, user_id, at) VALUES(?, ?, ?, ?, 1, ?, ?)', key, model, r.cost, r.ms, userId, now());
    return r;
  } catch (e) {
    run('INSERT INTO ai_calls(use, model, cost, ms, ok, user_id, at) VALUES(?, ?, 0, ?, 0, ?, ?)', key, model, Date.now() - started, userId, now());
    throw e;
  }
}

// The work of each use in the last 30 days. Students counts the students
// (not the teacher or the demo login) who asked.
export function workLast30() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  return USES.map(u => {
    const s = get(`SELECT COUNT(*) AS n, COALESCE(SUM(cost), 0) AS cost, SUM(CASE WHEN ok = 0 THEN 1 ELSE 0 END) AS failed
                   FROM ai_calls WHERE use = ? AND at >= ?`, u.key, since);
    const students = get(`SELECT COUNT(DISTINCT c.user_id) AS n FROM ai_calls c JOIN users x ON x.id = c.user_id
                          WHERE c.use = ? AND c.at >= ? AND x.role = 'student'`, u.key, since).n;
    const ms = all('SELECT ms FROM ai_calls WHERE use = ? AND at >= ? AND ok = 1 ORDER BY ms', u.key, since).map(r => r.ms);
    return { ...u, calls: s.n, cost: s.cost, failed: s.failed || 0, students, msMedian: ms.length ? ms[Math.floor(ms.length / 2)] : null };
  });
}
