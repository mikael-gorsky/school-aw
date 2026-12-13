// The site never says "lesson" (decision of 13 December 2026): Plaksha says
// "session", as its course outline does, and every other program "class".
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'w.hit@gmail.com', institution: 'Holon Institute of Technology', code: 'w-62121', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'w.pk@gmail.com', institution: 'Plaksha University', code: 'w-msai', programme: 'ase-plaksha' } });

const PAGES = ['/', '/program', '/class', '/study', '/study/1', '/projects', '/progress', '/account', '/agents', '/privacy'];
// The visible text only: tags, attributes and scripts removed.
const visible = html => html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, ' ').replace(/<[^>]*>/g, ' ');
// "lessons-learned" and "the lasting lesson" mean something learned, not a meeting.
const LESSON = /\blessons?\b(?!-learned)/i;

for (const [who, email, word] of [['a visitor', null, /\bclass(es)?\b/i], ['a HIT student', 'w.hit@gmail.com', /\bclass(es)?\b/i], ['a Plaksha student', 'w.pk@gmail.com', /\bsessions?\b/i]]) {
  test(`${who} never sees "lesson" and sees the program's word`, async () => {
    const jar = email ? (await signInDev(email)).jar : {};
    let seen = false;
    for (const p of PAGES) {
      const r = await req('GET', p, { jar });
      if (r.status !== 200) continue;
      const t = visible(r.text);
      assert.doesNotMatch(t, /\$\{/, `${p} shows an unfilled placeholder: ${(t.match(/.{0,60}\$\{.{0,30}/) || [""])[0]}`);
      assert.doesNotMatch(t.replace(/the lasting lesson/g, ''), LESSON, `${p}: ${(t.match(new RegExp(`.{0,40}${LESSON.source}.{0,40}`, 'i')) || [''])[0]}`);
      if (word.test(t)) seen = true;
    }
    assert.ok(seen);
  });
}

test('Plaksha pages say "Session", never "Class N"', async () => {
  const jar = (await signInDev('w.pk@gmail.com')).jar;
  const t = visible((await req('GET', '/program', { jar })).text);
  assert.doesNotMatch(t, /\bClass \d/);
});

test('the teacher pages never say "lesson"', async () => {
  const g = db.get("SELECT id FROM groups WHERE code = 'w-msai'").id;
  for (const p of ['/teacher/progress', `/teacher/progress?group=${g}`, '/teacher/quizzes', `/teacher/quizzes?group=${g}`, '/teacher/satisfaction', '/teacher/access', '/teacher/agents']) {
    const r = await req('GET', p, { jar: teacher.jar });
    if (r.status !== 200) continue;
    const t = visible(r.text);
    assert.doesNotMatch(t, /\$\{/, `${p} shows an unfilled placeholder: ${(t.match(/.{0,60}\$\{.{0,30}/) || [""])[0]}`);
    assert.doesNotMatch(t, LESSON, `${p}: ${(t.match(new RegExp(`.{0,40}${LESSON.source}.{0,40}`, 'i')) || [''])[0]}`);
  }
});
