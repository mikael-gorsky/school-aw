// A HEAD request asks only whether a page exists, without its content. Link
// checkers and network gateways, such as the one on the campus Wi-Fi, use it.
// Before 29 November 2026 every page answered it with "not found".
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { req, stop } from './helpers.js';

after(stop);

test('a HEAD request to a page gets the same answer as a visit, with no content', async () => {
  for (const path of ['/', '/program', '/privacy', '/signin']) {
    const get = await req('GET', path);
    const head = await req('HEAD', path);
    assert.equal(head.status, get.status, path);
    assert.equal(head.headers['content-type'], get.headers['content-type'], path);
    assert.equal(head.text, '', path);
  }
});

test('a HEAD request to a missing page still gets "not found"', async () => {
  assert.equal((await req('HEAD', '/no-such-page')).status, 404);
});

test('a HEAD request to a teacher page still sends a visitor to sign in', async () => {
  const r = await req('HEAD', '/teacher');
  assert.equal(r.status, (await req('GET', '/teacher')).status);
  assert.notEqual(r.status, 200);
});
