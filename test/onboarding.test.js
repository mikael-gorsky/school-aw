// The onboarding questionnaire (decision of 9 December 2026): every student
// answers it once, anonymously; the teacher sees it read-only and the totals
// of a group only from 5 or more answers.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';
import { questionnaire } from '../server/content.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
const emails = [1, 2, 3, 4, 5, 6].map(i => `onb.${i}@gmail.com`);
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: emails.join(', '), institution: 'Test', code: 'onb-1', programme: 'ase' } });
const g = db.get("SELECT * FROM groups WHERE code = 'onb-1'");
const qs = questionnaire().questions;

// A full set of answers: the first option of each choice question.
const pairs = (extra = []) => [...qs.filter(q => q.type !== 'text').map(q => [q.id, q.options[0]]), ['why', 'I like building things.'], ...extra];
const answer = (jar, p = pairs()) => req('POST', '/onboarding', { jar, form: p });

test('the questionnaire has at least 10 questions, each of a known type', () => {
  assert.ok(qs.length >= 10);
  for (const q of qs) assert.ok(['one', 'many', 'text'].includes(q.type));
});

test('a student sees the card on every page until answering, then never again', async () => {
  const s = await signInDev(emails[0]);
  for (const p of ['/program', '/class', '/progress']) assert.match((await req('GET', p, { jar: s.jar })).text, /Answer the questions/);
  assert.equal((await req('GET', '/onboarding', { jar: s.jar })).status, 200);
  const r = await answer(s.jar, pairs([['besides', qs[0].options[1]]]));
  assert.equal(r.status, 303);
  assert.doesNotMatch((await req('GET', '/program', { jar: s.jar })).text, /Answer the questions/);
  // A second answer is not recorded.
  await answer(s.jar);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM onboarding_answers WHERE group_id = ?', g.id).n, 1);
  const saved = JSON.parse(db.get('SELECT answers FROM onboarding_answers WHERE group_id = ?', g.id).answers);
  assert.deepEqual(saved.besides, [qs[0].options[0], qs[0].options[1]]);
});

test('the answers carry no user id, name or email', () => {
  const row = db.get('SELECT * FROM onboarding_answers WHERE group_id = ?', g.id);
  assert.deepEqual(Object.keys(row).sort(), ['answers', 'at', 'group_id', 'id', 'voter']);
  const u = db.get('SELECT * FROM users WHERE email = ?', emails[0]);
  assert.notEqual(row.voter, String(u.id));
  assert.doesNotMatch(row.answers + row.voter, /onb\.1|gmail/);
});

test('a choice question left empty, or an answer that is not an option, is refused', async () => {
  const s = await signInDev(emails[1]);
  const r = await answer(s.jar, pairs().filter(([k]) => k !== 'web'));
  assert.equal(r.status, 200);
  assert.match(r.text, /Please answer every question with options/);
  await answer(s.jar, pairs().map(([k, v]) => [k, k === 'web' ? 'Something made up' : v]));
  assert.equal(db.get('SELECT COUNT(*) AS n FROM onboarding_answers WHERE group_id = ?', g.id).n, 1);
});

test('the teacher sees the questionnaire read-only, and the totals only from 5 answers', async () => {
  let page = (await req('GET', `/teacher/onboarding?group=${g.id}`, { jar: teacher.jar })).text;
  assert.match(page, /1 <span[^>]*>of 2 answered/);
  assert.match(page, /appear when 5 or more/);
  assert.doesNotMatch(page, /I like building things/);
  assert.doesNotMatch(page, /<form method="post" action="\/onboarding"/);
  assert.match(page, /disabled/);
  for (const e of emails.slice(1, 5)) await answer((await signInDev(e)).jar);
  page = (await req('GET', `/teacher/onboarding?group=${g.id}`, { jar: teacher.jar })).text;
  assert.match(page, /5 of 5 students answered/);
  assert.match(page, /I like building things/);
  // The teacher cannot fill it in.
  assert.equal((await req('POST', '/onboarding', { jar: teacher.jar, form: pairs() })).status, 403);
});

test('the student finds their own answers in Download my data', async () => {
  const s = await signInDev(emails[0]);
  const d = (await req('GET', '/account/data.json', { jar: s.jar })).json();
  assert.equal(d.onboarding_answers.why, 'I like building things.');
});
