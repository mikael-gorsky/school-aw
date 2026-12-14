// The onboarding questionnaire (decision of 9 December 2026). Every student
// answers it once, after the first sign-in; until then a card at the top of
// every student page asks for it, without blocking the site. The answers are
// recorded with the student's name, since the teacher uses them to analyze
// progress. They carry no personal data in the sense of the privacy notice:
// no contact details, documents or ID numbers.
import { get, all, run, now } from './db.js';
import { questionnaire } from './content.js';
import { members } from './model.js';

// The questionnaire is there to learn about students before the course, so it
// is open only during the first 15% of a group's classes (owner's decision of
// 14 December 2026): once more than 15% of them have been held, the card and
// the page close. The HIT groups, on the course since October, never get it.
export const OPEN_SHARE = 0.15;
export function openForGroup(groupId, at = new Date()) {
  const r = get('SELECT COUNT(*) AS n, SUM(ends_at <= ?) AS held FROM lessons WHERE group_id = ?', at.toISOString(), groupId);
  return !r || !r.n || (r.held || 0) / r.n < OPEN_SHARE;
}
export function isOpen(user, at = new Date()) {
  if (!user) return false;
  if (user.role === 'demo') return true;
  return user.group_id != null && openForGroup(user.group_id, at);
}

export function hasAnswered(user) {
  return !!(user && get('SELECT 1 FROM onboarding WHERE user_id = ?', user.id));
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
  const { answers, missing } = readForm(form);
  if (missing.length) return { error: 'Please answer every question with options. Only the questions with a text box may stay empty.', answers };
  run('INSERT INTO onboarding(user_id, answers, at) VALUES(?, ?, ?) ON CONFLICT(user_id) DO NOTHING', user.id, JSON.stringify(answers), now());
  return { ok: true };
}

// The answers of a group: each student's own, and the totals of each choice
// question.
export function results(groupId) {
  const people = members(groupId);
  const byUser = new Map(all('SELECT o.user_id, o.answers, o.at FROM onboarding o JOIN users u ON u.id = o.user_id WHERE u.group_id = ?', groupId).map(r => [r.user_id, { ...JSON.parse(r.answers), at: r.at }]));
  const rows = people.filter(p => byUser.has(p.id)).map(p => ({ person: p, answers: byUser.get(p.id) }));
  const waiting = people.filter(p => !byUser.has(p.id));
  const questions = questionnaire().questions.map(q => q.type === 'text' ? q
    : { ...q, counts: q.options.map(o => rows.filter(r => (q.type === 'one' ? r.answers[q.id] === o : (r.answers[q.id] || []).includes(o))).length) });
  return { n: rows.length, size: people.length, rows, waiting, questions };
}
