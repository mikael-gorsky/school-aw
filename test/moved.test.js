// The site moved to theagentic.work (28 November 2026): the former address and
// the www form send every visit to the same page on the new address.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { req, stop } from './helpers.js';
import { config } from '../server/config.js';

after(stop);

test('a visit to the former address or to www goes to the same page on the site address', async () => {
  for (const host of ['school.mgorsky.net', 'www.theagentic.work', 'School.Mgorsky.net:443']) {
    const r = await req('GET', '/program?x=1', { headers: { 'x-forwarded-host': host } });
    assert.equal(r.status, 301);
    assert.equal(r.headers.location, config.baseUrl + '/program?x=1');
  }
});

test('a visit to the site address itself is served as usual', async () => {
  const r = await req('GET', '/');
  assert.equal(r.status, 200);
});
