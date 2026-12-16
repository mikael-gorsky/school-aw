// After sign-in the top line names each service in 1 word and adds Files,
// which opens the course files on My program (owner, 16 December 2026).
// A visitor keeps the longer names, which explain each part.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, stop } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'top.s@gmail.com', institution: 'Plaksha University', code: 'MSAI 2026/27', programme: 'ase-plaksha' } });
const nav = html => html.match(/<nav class="nav"[^]*?<\/nav>/)[0];
const tabs = html => html.match(/<nav class="tabbar"[^]*?<\/nav>/)[0];

test('a student sees short names and Files, which leads to the course files', async () => {
  const s = await signInDev('top.s@gmail.com');
  const page = (await req('GET', '/program', { jar: s.jar })).text;
  assert.match(nav(page), /href="\/program#files"[^>]*>[^]*?Files<\/a>/);
  assert.doesNotMatch(nav(page), /Test your understanding|Study alone|Submit projects/);
  assert.match(tabs(page), /href="\/program#files"/);
  assert.match(page, /id="files"/);
});

test('the teacher\'s Files opens the teacher\'s Files page', async () => {
  const page = (await req('GET', '/teacher/progress', { jar: teacher.jar })).text;
  assert.match(nav(page), /href="\/teacher\/files"/);
});

test('a visitor keeps the longer names and has no Files', async () => {
  const page = (await req('GET', '/')).text;
  assert.match(nav(page), /Test your understanding/);
  assert.doesNotMatch(nav(page), /Files/);
});

// Owner, 16 December 2026: My program has no documents card; the files the
// teacher shares are the only documents students see.
test('My program shows no documents card, for a student or a visitor', async () => {
  const s = await signInDev('top.s@gmail.com');
  const mine = (await req('GET', '/program', { jar: s.jar })).text;
  assert.match(mine, /<p class="ch">teacher<\/p>/);
  for (const page of [mine, (await req('GET', '/program')).text]) {
    assert.doesNotMatch(page, /<p class="ch">documents<\/p>|Program 2-pager|Grading rules|not published yet|the program documents/);
  }
});
