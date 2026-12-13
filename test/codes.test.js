// Registration and sign-in with a code sent by email (decision of 13 December
// 2026), for students whose addresses are not Google accounts.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';
import { useTestTransport, sent } from '../server/mail.js';

after(stop);
useTestTransport();
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/join-link', { jar: teacher.jar, form: { institution: 'Plaksha University', code: 'code-t', programme: 'ase-plaksha', word: 'plaksha-c' } });
const g = db.get("SELECT * FROM groups WHERE code = 'code-t'");
const codeFor = email => sent.filter(m => m.to === email && m.subject === 'Your code for the theagentic.work website').at(-1)?.text.match(/website: (\d{6})/)?.[1];
const tokenOf = loc => new URL(loc, 'http://x').searchParams.get('c');

test('the registration page asks only for a first name and an email address', async () => {
  const page = (await req('GET', '/join/plaksha-c')).text;
  assert.match(page, /name="first_name"/);
  assert.match(page, /name="email"/);
  assert.doesNotMatch(page, /group number|Register with Google/);
});

test('a request reaches the teacher only after the code sent to the address is typed', async () => {
  const jar = {};
  let r = await req('POST', '/join/plaksha-c', { jar, form: { first_name: 'Priya', email: 'Priya.S@plaksha.edu.in' } });
  assert.equal(r.status, 303);
  const token = tokenOf(r.location);
  assert.match(token, /^[0-9a-f]{32}$/);
  // No request yet, and the code is stored only as a hash.
  assert.equal(db.get("SELECT * FROM join_requests WHERE email = 'priya.s@plaksha.edu.in'"), undefined);
  const code = codeFor('priya.s@plaksha.edu.in');
  assert.match(code, /^\d{6}$/);
  assert.ok(!JSON.stringify(db.all('SELECT * FROM email_codes')).includes(code));
  // The code page says where the code went and what to do if it is in junk mail.
  const page = (await req('GET', r.location)).text;
  assert.match(page, /We sent a 6-digit code to priya\.s@plaksha\.edu\.in/);
  assert.match(page, /Safe senders and domains/);
  // A wrong code counts a try; the right one files the request, without signing in.
  r = await req('POST', '/join/plaksha-c/verify', { jar, form: { c: token, code: code === '000000' ? '111111' : '000000' } });
  assert.match(r.location, /left=4/);
  r = await req('POST', '/join/plaksha-c/verify', { jar, form: { c: token, code } });
  assert.match(r.location, /^\/join\/plaksha-c\?q=\d+&k=[0-9a-f]{24}/);
  assert.equal(jar.cookie, undefined);
  const q = db.get("SELECT * FROM join_requests WHERE email = 'priya.s@plaksha.edu.in'");
  assert.equal(q.state, 'waiting');
  assert.equal(q.first_name, 'Priya');
  assert.equal(q.group_id, g.id);
  assert.equal(db.get("SELECT * FROM permitted WHERE email = 'priya.s@plaksha.edu.in'"), undefined);
  // A code works once.
  r = await req('POST', '/join/plaksha-c/verify', { form: { c: token, code } });
  assert.match(r.location, /expired/);
});

test('a code allows 5 tries, and a registration code does not sign anyone in', async () => {
  let r = await req('POST', '/join/plaksha-c', { form: { first_name: 'Ravi', email: 'ravi@plaksha.edu.in' } });
  const token = tokenOf(r.location), code = codeFor('ravi@plaksha.edu.in');
  r = await req('POST', '/auth/code/verify', { form: { c: token, code } });
  assert.match(r.location, /expired/);
  const wrong = code === '999999' ? '888888' : '999999';
  for (let i = 0; i < 4; i++) await req('POST', '/join/plaksha-c/verify', { form: { c: token, code: wrong } });
  // The code was spent by the sign-in attempt above or by the tries; either way it no longer works.
  r = await req('POST', '/join/plaksha-c/verify', { form: { c: token, code } });
  assert.match(r.location, /expired/);
  assert.equal(db.get("SELECT * FROM join_requests WHERE email = 'ravi@plaksha.edu.in'"), undefined);
});

test('5 wrong tries end a code', async () => {
  let r = await req('POST', '/join/plaksha-c', { form: { first_name: 'Meera', email: 'meera@plaksha.edu.in' } });
  const token = tokenOf(r.location), code = codeFor('meera@plaksha.edu.in');
  const wrong = code === '999999' ? '888888' : '999999';
  for (let i = 0; i < 5; i++) r = await req('POST', '/join/plaksha-c/verify', { form: { c: token, code: wrong } });
  assert.match(r.location, /expired/);
  r = await req('POST', '/join/plaksha-c/verify', { form: { c: token, code } });
  assert.match(r.location, /expired/);
});

test('an expired code does not work', async () => {
  let r = await req('POST', '/join/plaksha-c', { form: { first_name: 'Old', email: 'old@plaksha.edu.in' } });
  const token = tokenOf(r.location), code = codeFor('old@plaksha.edu.in');
  db.run('UPDATE email_codes SET created_at = ? WHERE token = ?', new Date(Date.now() - 11 * 60e3).toISOString(), token);
  r = await req('POST', '/join/plaksha-c/verify', { form: { c: token, code } });
  assert.match(r.location, /expired/);
});

test('a sign-in code goes only to an address on a list, never to the teacher', async () => {
  const before = sent.length;
  let r = await req('POST', '/auth/code', { form: { email: 'priya.s@plaksha.edu.in' } });
  assert.match(r.location, /not%20registered/);
  r = await req('POST', '/auth/code', { form: { email: 'teacher@example.com' } });
  assert.match(r.location, /not%20registered/);
  r = await req('POST', '/join/plaksha-c', { form: { first_name: 'T', email: 'teacher@example.com' } });
  assert.match(r.location, /cannot%20register/);
  assert.equal(sent.length, before);
});

test('after the teacher confirms, the student signs in with a code', async () => {
  const q = db.get("SELECT * FROM join_requests WHERE email = 'priya.s@plaksha.edu.in'");
  await req('POST', '/teacher/access/request', { jar: teacher.jar, form: { id: q.id, do: 'confirm' } });
  const ok = sent.filter(m => m.to === 'priya.s@plaksha.edu.in' && /can now sign in/.test(m.subject)).at(-1);
  assert.match(ok.text, /^Hello Priya,/);
  assert.match(ok.text, /press "Send me a code"/);
  assert.match(ok.text, /Theagentic\.work$/);
  const jar = {};
  let r = await req('POST', '/auth/code', { jar, form: { email: 'priya.s@plaksha.edu.in' } });
  const token = tokenOf(r.location), code = codeFor('priya.s@plaksha.edu.in');
  assert.match((await req('GET', r.location)).text, /Type the code we sent you/);
  r = await req('POST', '/auth/code/verify', { jar, form: { c: token, code } });
  assert.match(r.location, /^\/register\?done=1$/);
  assert.ok(jar.cookie);
  const u = db.get("SELECT * FROM users WHERE email = 'priya.s@plaksha.edu.in'");
  assert.equal(u.group_id, g.id);
  assert.equal(u.first_name, 'Priya');
  assert.equal(u.role, 'student');
});

test('asking for codes again and again is limited', async () => {
  let r;
  for (let i = 0; i < 4; i++) r = await req('POST', '/join/plaksha-c', { form: { first_name: 'Spam', email: 'flood@plaksha.edu.in' } });
  assert.match(r.location, /Too%20many/);
  assert.equal(sent.filter(m => m.to === 'flood@plaksha.edu.in').length, 3);
});
