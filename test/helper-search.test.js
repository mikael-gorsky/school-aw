// The Teaching Assistant searches the textbook for each question; a question
// in another language is first turned into English search words by a small
// model, which gets the question only (2 December 2026).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stop, realFetch } from './helpers.js';
import { config } from '../server/config.js';
import { findSections, systemBlocks } from '../server/helper.js';

after(stop);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saw-book-'));
fs.writeFileSync(path.join(dir, 'textbook-testbook.txt'), `1 Agents
1.1 Verification Before Trust
Verification means checking each change with tests.
1.2 Briefing
The briefing is the context file the agent reads.
`);
config.dataDir = dir;

function stubApi(reply) {
  const sent = [];
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://openrouter.ai/api')) return realFetch(url, opts);
    sent.push(JSON.parse(opts.body));
    return new Response(JSON.stringify({ model: 'openai/gpt-6-luna', choices: [{ message: { content: reply }, finish_reason: 'stop' }], usage: { cost: 0.0001 } }), { status: 200 });
  };
  return { sent, restore: () => { globalThis.fetch = original; } };
}

test('an English question is searched directly, with no extra call', async () => {
  const api = stubApi('unused');
  try {
    const found = await findSections('testbook', [{ role: 'user', content: 'How do I verify with tests?' }]);
    assert.equal(api.sent.length, 0);
    assert.equal(found[0].title, '1.1 Verification Before Trust');
  } finally { api.restore(); }
});

test('a Hebrew question is turned into English search words by the small model, which gets only the question', async () => {
  const api = stubApi('verification tests checking');
  try {
    const q = 'איך אני בודק את השינויים עם בדיקות?';
    const found = await findSections('testbook', [{ role: 'user', content: q }]);
    assert.equal(api.sent.length, 1);
    assert.equal(api.sent[0].model, config.searchModel);
    assert.deepEqual(api.sent[0].messages.filter(m => m.role !== 'system'), [{ role: 'user', content: q }]);
    assert.equal(found[0].title, '1.1 Verification Before Trust');
  } finally { api.restore(); }
});

test('the found sections go after the cached part, and the whole book is never sent', async () => {
  const found = await findSections('testbook', [{ role: 'user', content: 'What is the briefing file?' }]);
  const blocks = systemBlocks('ase', 'Today is Tuesday.', found);
  const cached = blocks.findIndex(b => b.cache_control);
  const sections = blocks.findIndex(b => /Passages of the written core of the course that match/.test(b.text));
  assert.ok(sections > cached);
  assert.match(blocks[sections].text, /1\.2 Briefing/);
  assert.doesNotMatch(blocks[sections].text, /Verification means/);
  assert.equal(blocks.at(-1).text, 'Today is Tuesday.');
});
