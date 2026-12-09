// The onboarding questionnaire (decision of 9 December 2026). Every student
// answers it once, after the first sign-in; until then a card at the top of
// every student page asks for it, without blocking the site. Answers are
// anonymous like the surveys: they carry a one-way voter key instead of a user
// id, and the teacher sees them only as totals from 5 or more students of a
// group (MIN_GROUP, decision of 29 October 2026).
import { get, all, run, now, voterKey } from './db.js';
import { questionnaire } from './content.js';
import { MIN_GROUP } from './model.js';

const SCOPE = 'onboarding';
const keyOf = user => voterKey(user.id, SCOPE);

export function hasAnswered(user) {
  return !!(user && user.group_id && get('SELECT 1 FROM onboarding_answers WHERE group_id = ? AND voter = ?', user.group_id, keyOf(user)));
}

// Reads the form against the questions: a single answer must be one of the
// options, several answers only options, free text at most 1000 characters.
// Every choice question needs an answer; free text is optional.
export function readForm(form) {
  const out = {}; const missing = [];
  for (const q of questionnaire().questions) {
    const raw = form[q.id];
    if (q.type === 'text') { const t = String(Array.isArray(raw) ? raw[0] : raw || '').trim().slice(0, 1000); if (t) out[q.id] = t; continue; }
    const vals = (Array.isArray(raw) ? raw : raw == null ? [] : [raw]).map(String).filter(v => q.options.includes(v));
    if (!vals.length) { missing.push(q.id); continue; }
    out[q.id] = q.type === 'one' ? vals[0] : [...new Set(vals)];
  }
  return { answers: out, missing };
}

export function save(user, form) {
  if (!user || !user.group_id) return { error: 'You are not in a group yet.' };
  const { answers, missing } = readForm(form);
  if (missing.length) return { error: 'Please answer every question with options. Only the questions with a text box may stay empty.', answers };
  run('INSERT INTO onboarding_answers(group_id, voter, answers, at) VALUES(?, ?, ?, ?) ON CONFLICT(group_id, voter) DO NOTHING', user.group_id, keyOf(user), JSON.stringify(answers), now());
  return { ok: true };
}

// The student's own answers, for "Download my data".
export function myAnswers(user) {
  const r = user && user.group_id && get('SELECT answers, at FROM onboarding_answers WHERE group_id = ? AND voter = ?', user.group_id, keyOf(user));
  return r ? { ...JSON.parse(r.answers), at: r.at } : null;
}

// The totals of a group: for each choice question, how many chose each option;
// for each text question, the answers in no particular order. Nothing is shown
// below 5 answers.
export function results(groupId) {
  const rows = all('SELECT answers FROM onboarding_answers WHERE group_id = ?', groupId).map(r => JSON.parse(r.answers));
  const n = rows.length;
  if (n < MIN_GROUP) return { n, shown: false };
  const questions = questionnaire().questions.map(q => {
    if (q.type === 'text') return { ...q, texts: rows.map(r => r[q.id]).filter(Boolean).sort() };
    const counts = q.options.map(o => rows.filter(r => (q.type === 'one' ? r[q.id] === o : (r[q.id] || []).includes(o))).length);
    return { ...q, counts };
  });
  return { n, shown: true, questions };
}
