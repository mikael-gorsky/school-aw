// The Tribunal at HIT asks for the address of the hosted application, as the
// one at Plaksha does; the individual project does not (decision of
// 27 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop, realFetch } from './helpers.js';
import { programme, rulesText } from '../server/content.js';

// The check of the repository must not reach GitHub from a test.
globalThis.fetch = async () => new Response('{}', { status: 404 });
after(() => { globalThis.fetch = realFetch; return stop(); });

const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'dana.l@gmail.com', institution: 'Holon Institute of Technology', code: '62121-9', programme: 'ase' } });
const s = await signInDev('dana.l@gmail.com');
const user = db.get("SELECT * FROM users WHERE email = 'dana.l@gmail.com'");
const REPO = 'https://github.com/dana/tribunal';
const APP = 'https://dana-tribunal.example.com';
const page = async kind => (await req('GET', `/projects?kind=${kind}`, { jar: s.jar })).text;
const row = () => ({ ...db.get("SELECT * FROM projects WHERE user_id = ? AND kind = 'tribunal'", user.id) });

test('only the Tribunal asks for the address of the application', async () => {
  assert.match(await page('tribunal'), /name="app"/);
  assert.doesNotMatch(await page('own'), /name="app"/);
});

test('the rules ask for a hosted Tribunal, on the page and for the tutor', async () => {
  assert.match(await page('tribunal'), /publicly hosted, working application that can run a full live trial/);
  assert.match(rulesText('ase'), /must be a publicly hosted, working application that can run a full live trial/);
});

test('the rules say what is graded, and that the HIT application is proof only', async () => {
  const graded = /Only the content of your public GitHub repository is graded: the code, and also the documents/;
  const proof = /application itself is not graded, but it must work correctly and be publicly accessible/;
  const p = await page('tribunal');
  assert.match(p, graded);
  assert.match(p, proof);
  for (const id of ['ase', 'ase-plaksha']) {
    assert.match(rulesText(id), graded);
    assert.match(programme(id).projectRules.join(' '), graded);
  }
  assert.match(rulesText('ase'), proof);
  const plaksha = /application must work correctly and be publicly accessible, as proof that your Tribunal works\. The application itself is not graded/;
  assert.match(rulesText('ase-plaksha'), plaksha);
  assert.match(programme('ase-plaksha').projectRules.join(' '), plaksha);
});

test('a Tribunal submitted before the field existed stays, and takes the address', async () => {
  db.run("INSERT INTO projects(user_id, kind, repo, submitted_at) VALUES(?, 'tribunal', ?, '2026-12-01T10:00:00.000Z')", user.id, REPO);
  const before = row();
  db.run("INSERT INTO checks(project_id, at, results, passed, warnings, failed, feedback) VALUES(?, '2026-12-01T10:00:05.000Z', '[]', 6, 0, 0, '')", before.id);
  assert.ok((await page('tribunal')).includes(`value="${REPO}"`));

  await req('POST', '/projects/submit', { jar: s.jar, form: { kind: 'tribunal', repo: REPO, app: APP } });
  assert.deepEqual(row(), { ...before, app_url: APP });
  // The earlier check stays in the history, next to the new one.
  assert.equal(db.get("SELECT COUNT(*) AS n FROM checks WHERE project_id = ? AND at = '2026-12-01T10:00:05.000Z'", before.id).n, 1);
  assert.ok((await page('tribunal')).includes(`value="${APP}"`));

});

// Decision of 27 December 2026: the address is required at HIT.
test('a Tribunal without the address is refused and changes nothing; the individual project needs none', async () => {
  const before = row();
  assert.match(await page('tribunal'), /name="app" type="url" required/);
  for (const app of ['', 'http://dana-tribunal.example.com']) {
    const r = await req('POST', '/projects/submit', { jar: s.jar, form: { kind: 'tribunal', repo: `${REPO}-2`, app } });
    assert.match(decodeURIComponent(r.location), /must start with https/);
    assert.deepEqual(row(), before);
  }
  await req('POST', '/projects/submit', { jar: s.jar, form: { kind: 'own', repo: 'https://github.com/dana/own' } });
  assert.equal(db.get("SELECT repo FROM projects WHERE user_id = ? AND kind = 'own'", user.id).repo, 'https://github.com/dana/own');
});

// Decision of 29 December 2026: the address is required at Plaksha too.
test('at Plaksha the address is required too, and an earlier submission stays', async () => {
  await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'ravi.k@gmail.com', institution: 'Plaksha University', code: 'MSAI-9', programme: 'ase-plaksha' } });
  const p = await signInDev('ravi.k@gmail.com');
  const id = db.get("SELECT id FROM users WHERE email = 'ravi.k@gmail.com'").id;
  const mine = () => ({ ...db.get('SELECT * FROM projects WHERE user_id = ?', id) });
  db.run("INSERT INTO projects(user_id, kind, repo, submitted_at) VALUES(?, 'tribunal', 'https://github.com/ravi/tribunal', '2026-12-22T10:00:00.000Z')", id);
  const before = mine();
  assert.match((await req('GET', '/projects', { jar: p.jar })).text, /name="app" type="url" required/);
  const r = await req('POST', '/projects/submit', { jar: p.jar, form: { kind: 'tribunal', repo: 'https://github.com/ravi/tribunal', app: '' } });
  assert.match(decodeURIComponent(r.location), /must start with https/);
  assert.deepEqual(mine(), before);
  await req('POST', '/projects/submit', { jar: p.jar, form: { kind: 'tribunal', repo: 'https://github.com/ravi/tribunal', app: APP } });
  assert.deepEqual(mine(), { ...before, app_url: APP });
});
