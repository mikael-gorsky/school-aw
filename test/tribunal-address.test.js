// The Tribunal at HIT asks for the address of the hosted application, as the
// one at Plaksha does; the individual project does not (decision of
// 27 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop, realFetch } from './helpers.js';
import { rulesText } from '../server/content.js';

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

  // Running the check again with the field left empty keeps the address.
  await req('POST', '/projects/submit', { jar: s.jar, form: { kind: 'tribunal', repo: REPO, app: '' } });
  assert.equal(row().app_url, APP);
});
