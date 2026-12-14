// Registration by request through a link (decision of 9 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';
import { useTestTransport, sent } from '../server/mail.js';

after(stop);
useTestTransport();
const teacher = await signInDev('teacher@example.com');
const join = (email, word, jar = {}) => req('POST', '/auth/dev', { jar, form: { email, intent: `join:${word}` } });

test('the teacher makes a registration link for a new group', async () => {
  const r = await req('POST', '/teacher/access/join-link', { jar: teacher.jar, form: { institution: 'Plaksha University', code: 'ase-t3', programme: 'ase', word: 'plaksha' } });
  assert.equal(r.status, 303);
  const g = db.get("SELECT * FROM groups WHERE code = 'ase-t3'");
  assert.ok(g);
  assert.equal(db.get("SELECT group_id FROM join_links WHERE code = 'plaksha'").group_id, g.id);
  assert.equal((await req('GET', '/join/plaksha')).status, 200);
  assert.equal((await req('GET', '/join/nothing-here')).status, 404);
});

test('an address on no list files a request through the link, and is not signed in', async () => {
  const jar = {};
  const r = await join('Asha.K@gmail.com', 'plaksha', jar);
  assert.equal(jar.cookie, undefined);
  assert.equal(r.status, 303);
  assert.match(r.location, /^\/join\/plaksha\?q=\d+&k=[0-9a-f]{24}&m=1$/);
  assert.equal(db.get("SELECT * FROM users WHERE email = 'asha.k@gmail.com'"), undefined);
  assert.equal(db.get("SELECT * FROM permitted WHERE email = 'asha.k@gmail.com'"), undefined);
  const q = db.get("SELECT * FROM join_requests WHERE email = 'asha.k@gmail.com'");
  assert.equal(q.state, 'waiting');
  // The screen and the email say that the teacher confirms and how to sign in
  // then; nobody is asked to send an email (decision of 13 December 2026).
  const page = (await req('GET', r.location)).text;
  assert.match(page, /waits for your teacher/);
  assert.match(page, /asha\.k@gmail\.com/);
  assert.match(page, /Junk Email or Spam folder/);
  assert.doesNotMatch(page, /group number|subject &quot;Registration|subject "Registration/);
  const mail = sent.find(m => m.to === 'asha.k@gmail.com');
  assert.match(mail.subject, /theagentic\.work website/);
  assert.match(mail.text, /sign in at .*\/signin: type your email address/);
  assert.match(mail.text, /add info@theagentic\.work to your safe senders/);
  assert.doesNotMatch(mail.text, /Registration"|group number/);
  // A wrong key shows no request.
  assert.doesNotMatch((await req('GET', `/join/plaksha?q=${q.id}&k=000000000000000000000000`)).text, /asha\.k@gmail\.com/);
  // Asking again files no second request and sends no second email.
  await join('asha.k@gmail.com', 'plaksha');
  assert.equal(db.get("SELECT COUNT(*) AS n FROM join_requests WHERE email = 'asha.k@gmail.com'").n, 1);
  assert.equal(sent.filter(m => m.to === 'asha.k@gmail.com').length, 1);
});

test('without the link, an address on no list is still refused', async () => {
  const r = await req('POST', '/auth/dev', { form: { email: 'stranger@gmail.com', intent: 'register' } });
  assert.match(r.location, /e=refused/);
  assert.equal(db.get("SELECT * FROM join_requests WHERE email = 'stranger@gmail.com'"), undefined);
});

test('only the teacher confirms; then the student is on the list, gets an email and signs in', async () => {
  const q = db.get("SELECT * FROM join_requests WHERE email = 'asha.k@gmail.com'");
  const student = await signInDev('someone.listed@gmail.com');
  await req('POST', '/teacher/access/request', { jar: student.jar, form: { id: q.id, do: 'confirm' } });
  assert.equal(db.get('SELECT state FROM join_requests WHERE id = ?', q.id).state, 'waiting');
  await req('POST', '/teacher/access/request', { jar: teacher.jar, form: { id: q.id, do: 'confirm' } });
  assert.equal(db.get('SELECT state FROM join_requests WHERE id = ?', q.id).state, 'confirmed');
  const g = db.get("SELECT * FROM groups WHERE code = 'ase-t3'");
  assert.equal(db.get("SELECT group_id FROM permitted WHERE email = 'asha.k@gmail.com'").group_id, g.id);
  assert.ok(sent.some(m => m.to === 'asha.k@gmail.com' && /can now sign in/.test(m.subject)));
  const jar = {};
  const r = await req('POST', '/auth/dev', { jar, form: { email: 'asha.k@gmail.com', intent: 'join:plaksha' } });
  assert.match(r.location, /^\/register\?done=1$/);
  assert.ok(jar.cookie);
  assert.equal(db.get("SELECT group_id FROM users WHERE email = 'asha.k@gmail.com'").group_id, g.id);
});

test('a declined request puts nobody on the list', async () => {
  await join('nobody.here@gmail.com', 'plaksha');
  const q = db.get("SELECT * FROM join_requests WHERE email = 'nobody.here@gmail.com'");
  await req('POST', '/teacher/access/request', { jar: teacher.jar, form: { id: q.id, do: 'decline' } });
  assert.equal(db.get('SELECT state FROM join_requests WHERE id = ?', q.id).state, 'declined');
  assert.equal(db.get("SELECT * FROM permitted WHERE email = 'nobody.here@gmail.com'"), undefined);
});

// Decision of 14 December 2026: each new request is announced to the teacher
// by email, at the address kept in the setting join_notify_email.
test('each new request emails the teacher once, when the address is set', async () => {
  const { setSetting } = await import('../server/db.js');
  setSetting('join_notify_email', 'notify@example.com');
  await join('bina.r@gmail.com', 'plaksha');
  const note = sent.filter(m => m.to === 'notify@example.com');
  assert.equal(note.length, 1);
  assert.match(note[0].subject, /Registration request: .*Plaksha University/);
  assert.match(note[0].text, /bina\.r@gmail\.com/);
  assert.match(note[0].text, /\/teacher\/access/);
  await join('bina.r@gmail.com', 'plaksha');
  assert.equal(sent.filter(m => m.to === 'notify@example.com').length, 1);
  setSetting('join_notify_email', '');
});
