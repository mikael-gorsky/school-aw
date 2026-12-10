// A student never learns of other groups on the site (owner's question of
// 9 December 2026): no page a signed-in student opens names another group,
// institution or program.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, stop } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'hit.a@gmail.com', institution: 'Holon Institute of Technology', code: '62121-2', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'pk.a@gmail.com', institution: 'Plaksha University', code: 'MSAI 2026/27', programme: 'ase-plaksha' } });

const PAGES = ['/', '/program', '/class', '/study', '/study/1', '/projects', '/progress', '/account', '/onboarding', '/agents', '/contact', '/privacy'];

for (const [email, others] of [
  ['pk.a@gmail.com', [/Holon/, /62121/, /\bHIT\b/, /Israel time/]],
  ['hit.a@gmail.com', [/Plaksha/, /MSAI/, /India time/]],
]) {
  test(`${email} sees no other group on any page`, async () => {
    const s = await signInDev(email);
    for (const p of PAGES) {
      const r = await req('GET', p, { jar: s.jar });
      assert.equal(r.status, 200, p);
      for (const re of others) assert.doesNotMatch(r.text, re, `${p} shows ${re}`);
    }
  });
}

// Before sign-in the site does not know the visitor, so the example screens
// name no institution and no group (decision of 10 December 2026).
test('a visitor sees no institution or group on any page', async () => {
  for (const p of PAGES) {
    const r = await req('GET', p);
    for (const re of [/Holon/, /62121/, /\bHIT\b/, /Plaksha/, /MSAI/]) assert.doesNotMatch(r.text, re, `${p} shows ${re}`);
  }
});

// The name of the site in the top left corner leads to the home page for
// everyone, signed in or not (owner, 10 December 2026).
test('the name of the site leads to the home page, which opens for every role', async () => {
  for (const jar of [undefined, (await signInDev('pk.a@gmail.com')).jar, (await signInDev('teacher@example.com')).jar]) {
    const r = await req('GET', '/', { jar });
    assert.equal(r.status, 200);
    assert.match(r.text, /<a class="brand" href="\/">/);
  }
});
