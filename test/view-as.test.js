// The teacher can view the student side as a new student of any group
// (decision of 15 December 2026). Only the teacher can switch, nothing is saved
// in this view except a question to the tutor or the Teaching Assistant, and
// no real student's answers show.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, signInDemo, stop, db, base } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'hit.v@gmail.com', institution: 'Holon Institute of Technology', code: '62121-2', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'pk.v@gmail.com', institution: 'Plaksha University', code: 'MSAI 2026/27', programme: 'ase-plaksha' } });
const gid = code => db.get('SELECT id FROM groups WHERE code = ?', code).id;
const withView = (jar, id) => ({ cookie: `${jar.cookie}; saw_view=${id}` });

test('the teacher switches to a group and sees its student pages', async () => {
  const r = await req('POST', '/view', { jar: teacher.jar, form: { group: String(gid('MSAI 2026/27')) } });
  assert.equal(r.status, 303);
  assert.equal(r.location, '/program');
  assert.match(r.headers['set-cookie'], new RegExp(`saw_view=${gid('MSAI 2026/27')}`));
  const jar = withView(teacher.jar, gid('MSAI 2026/27'));
  for (const p of ['/program', '/class', '/study', '/study/1', '/projects', '/progress']) {
    const page = await req('GET', p, { jar });
    assert.equal(page.status, 200, p);
    assert.match(page.text, /You see the site as a new student of/, p);
    assert.match(page.text, /MSAI 2026\/27/, p);
    assert.doesNotMatch(page.text, /Holon|62121.*· student/, p);
  }
});

test('the teacher pages still open as the teacher while viewing', async () => {
  const jar = withView(teacher.jar, gid('62121-2'));
  const r = await req('GET', '/teacher/access', { jar });
  assert.equal(r.status, 200);
  assert.match(r.text, /See the site as a new student of/);
});

test('nothing is saved while viewing as a student', async () => {
  const jar = withView(teacher.jar, gid('62121-2'));
  const before = db.get('SELECT COUNT(*) n FROM onboarding').n;
  const r = await req('POST', '/onboarding', { jar, form: { q1: 'x' }, headers: { referer: base + '/onboarding' } });
  assert.equal(r.status, 303);
  assert.match(decodeURIComponent(r.headers['set-cookie']), /nothing is saved/);
  assert.equal(db.get('SELECT COUNT(*) n FROM onboarding').n, before);
  const a = await req('POST', '/account', { jar, form: { first_name: 'Changed' } });
  assert.equal(a.status, 303);
  assert.notEqual(db.get("SELECT first_name FROM users WHERE email = 'teacher@example.com'").first_name, 'Changed');
});

test('back to teacher view clears the choice', async () => {
  const r = await req('POST', '/view', { jar: withView(teacher.jar, gid('62121-2')), form: { group: '' } });
  assert.equal(r.status, 303);
  assert.equal(r.location, '/teacher/progress');
  assert.match(r.headers['set-cookie'], /saw_view=;/);
});

test('a student or the demo login cannot switch, and the cookie does nothing for them', async () => {
  const s = await signInDev('hit.v@gmail.com');
  const r = await req('POST', '/view', { jar: s.jar, form: { group: String(gid('MSAI 2026/27')) } });
  assert.equal(r.status, 403);
  const page = await req('GET', '/program', { jar: withView(s.jar, gid('MSAI 2026/27')) });
  assert.equal(page.status, 200);
  assert.doesNotMatch(page.text, /MSAI|Plaksha|student view/);
  const d = await signInDemo();
  assert.equal((await req('POST', '/view', { jar: d.jar, form: { group: String(gid('62121-2')) } })).status, 403);
  assert.equal((await req('POST', '/view', { form: { group: String(gid('62121-2')) } })).status, 403);
});

test('someone outside the group gets blank figures, not an error', async () => {
  const M = await import('../server/model.js');
  const matrix = { lessons: [{ opened: 3, written: 0, kinds: { before: { scored: 2 }, after: { scored: 3 } } }], per: new Map() };
  const live = M.personLive(matrix, 999);
  assert.equal(live.cells.length, 1);
  assert.equal(live.answered, 0);
  assert.equal(live.cells[0].answered, 0);
});

// The teacher's address never shows in the student view; a real student
// still sees their own (owner, 15 and 16 December 2026).
test('the student view shows no teacher address, a student sees their own', async () => {
  const jar = withView(teacher.jar, gid('62121-2'));
  for (const p of ['/program', '/progress', '/class', '/account']) assert.doesNotMatch((await req('GET', p, { jar })).text, /teacher@example\.com/, p);
  const s = await signInDev('hit.v@gmail.com');
  for (const p of ['/program', '/progress']) assert.match((await req('GET', p, { jar: s.jar })).text.split('<main')[1], /hit\.v@gmail\.com/, p);
});
