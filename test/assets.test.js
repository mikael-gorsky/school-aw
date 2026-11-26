// The site's own files are linked with a version, so the browser keeps them
// between pages instead of fetching them on every click (26 November 2026).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { req, stop } from './helpers.js';

after(stop);

const linked = html => [...html.matchAll(/(?:href|src)="(\/static\/[^"]+)"/g)].map(m => m[1]);

test('every page links the stylesheet, script and icon with a version', async () => {
  const r = await req('GET', '/');
  const urls = linked(r.text);
  for (const f of ['/static/app.css', '/static/app.js', '/static/assistant.svg']) {
    assert.ok(urls.some(u => /^[^?]+\?v=[0-9a-f]{12}$/.test(u) && u.startsWith(f + '?')), `${f} has a version`);
  }
});

test('a file asked for with its current version is kept by the browser for a year', async () => {
  for (const u of linked((await req('GET', '/')).text)) {
    const r = await req('GET', u);
    assert.equal(r.status, 200);
    assert.match(r.headers['cache-control'], /max-age=31536000, immutable/);
  }
});

test('a file asked for without a version, or with an old one, is checked again each time', async () => {
  for (const u of ['/static/app.css', '/static/app.css?v=000000000000', '/favicon.ico']) {
    const r = await req('GET', u);
    assert.equal(r.status, 200);
    assert.equal(r.headers['cache-control'], 'no-cache');
    assert.ok(r.headers.etag);
    const again = await req('GET', u, { headers: { 'if-none-match': r.headers.etag } });
    assert.equal(again.status, 304);
  }
});

test('the script loads the CSV reader by its current version', async () => {
  const js = linked((await req('GET', '/')).text).find(u => u.startsWith('/static/app.js'));
  const body = (await req('GET', js)).text;
  const csv = body.match(/'(\/static\/csv\.js\?v=[0-9a-f]{12})'/);
  assert.ok(csv, 'app.js imports csv.js with a version');
  const r = await req('GET', csv[1]);
  assert.equal(r.status, 200);
  assert.match(r.headers['cache-control'], /immutable/);
  assert.match(r.text, /export function readPermitCsv/);
});
