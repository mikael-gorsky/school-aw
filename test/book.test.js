// The Teaching Assistant gets the textbook's table of contents and only the
// sections that match the question, not the whole book (2 December 2026).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { indexBook } from '../server/book.js';
import { stop } from './helpers.js';

after(stop);

const BOOK = `Front words of the book.
Contents
  1 Agents
  1.1 Introduction
1 Agents
Opening of the chapter about agents.
1.1 Introduction
Agents act on behalf of the engineer.
  1.1 Classify, 10 min. An exercise that is indented and is not a heading.
1.2 Verification Before Trust
Verification means checking each change with tests before it is trusted.
2 Context
2.1 Briefing the Agent
The briefing is the context file the agent reads before it starts.
Glossary
`;

test('the book is split at its chapter and section headings, and the contents list is kept', () => {
  const ix = indexBook(BOOK);
  assert.match(ix.toc, /^Chapter 1: Agents$/m);
  assert.match(ix.toc, /^ {2}1\.2 Verification Before Trust$/m);
  assert.match(ix.toc, /^Chapter 2: Context$/m);
  assert.doesNotMatch(ix.toc, /Classify/, 'an indented exercise is not a heading');
});

test('a question gets the sections that match it, in book order', () => {
  const ix = indexBook(BOOK);
  const found = ix.find('How do I check a change with tests to verify it?');
  assert.equal(found[0].title, '1.2 Verification Before Trust');
  assert.ok(!found.some(p => p.title === '2.1 Briefing the Agent'));
  const brief = ix.find('what goes in the briefing context file');
  const hit = brief.find(p => p.title === '2.1 Briefing the Agent');
  assert.ok(hit);
  assert.equal(hit.chapter, 'Chapter 2: Context');
  assert.ok(!brief.some(p => p.title === '1.2 Verification Before Trust'));
});

test('a question with no matching words gets no sections', () => {
  assert.deepEqual(indexBook(BOOK).find('zebra'), []);
});

test('the sections stay within the size given', () => {
  const big = '1 Big\n' + Array.from({ length: 20 }, (_, i) => `1.${i + 1} Part ${i}\n${'agent work '.repeat(300)}`).join('\n');
  const found = indexBook(big).find('agent work', { budget: 10000, max: 8 });
  assert.ok(found.length >= 1);
  assert.ok(found.reduce((s, p) => s + p.text.length, 0) <= 10000);
});
