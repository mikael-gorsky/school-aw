// The site is called The Agentic Work since 28 November 2026. The old name
// suggested a school, which sends a mixed signal next to the universities where
// the owner teaches.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { req, stop, db } from './helpers.js';

after(stop);

test('the pages carry the new name and a Contact us link, and never the old name', async () => {
  for (const p of ['/', '/agents', '/contact', '/signin', '/register', '/privacy', '/program']) {
    const r = await req('GET', p);
    assert.equal(r.status, 200, p);
    assert.match(r.text, /<title>[^<]*The Agentic Work<\/title>/, p);
    assert.match(r.text, />Contact us</, p);
    assert.doesNotMatch(r.text, /School of Agentic Work|\bSAW\b/, p);
  }
});

test('the demo group carries no old name', () => {
  assert.equal(db.get('SELECT institution FROM groups WHERE is_demo = 1').institution, 'Demo');
});
