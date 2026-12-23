// @reviewer checks structure and history only, and never grades.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRepo, judgeCommits, judgeTree, feedbackFrom } from '../server/reviewer.js';
import { programme } from '../server/content.js';

const commit = (date, message) => ({ commit: { author: { date }, message } });

test('only GitHub repository addresses are accepted', () => {
  assert.deepEqual(parseRepo('https://github.com/name/project.git'), { owner: 'name', repo: 'project', url: 'https://github.com/name/project' });
  assert.equal(parseRepo('https://gitlab.com/name/project'), null);
  assert.equal(parseRepo('javascript:alert(1)'), null);
});

test('work spread over weeks passes, and work done in a day fails', () => {
  const spread = Array.from({ length: 12 }, (_, i) => commit(new Date(Date.UTC(2026, 8, 1 + i * 3)).toISOString(), 'Add the login page and its tests'));
  assert.equal(judgeCommits(spread).spread.state, 'ok');
  const rushed = Array.from({ length: 12 }, (_, i) => commit(new Date(Date.UTC(2026, 8, 1, i)).toISOString(), 'Add a part of the site'));
  assert.equal(judgeCommits(rushed).spread.state, 'bad');
});

test('a course of a few days passes on 3 days, warns on 2 and fails on 1', () => {
  const rules = programme('ase-plaksha').projectCheck;
  const on = days => Array.from({ length: days }, (_, i) => commit(new Date(Date.UTC(2026, 11, 21 + i, 8)).toISOString(), 'Add the panel of judges'));
  assert.equal(judgeCommits(on(3), rules).spread.state, 'ok');
  assert.equal(judgeCommits(on(2), rules).spread.state, 'warn');
  const one = judgeCommits(on(1), rules).spread;
  assert.equal(one.state, 'bad');
  assert.doesNotMatch(one.detail + feedbackFrom([{ key: 'spread', state: 'bad' }], rules), /weeks/);
  // The semester course keeps its own thresholds.
  assert.equal(programme('ase').projectCheck, undefined);
  assert.equal(judgeCommits(on(3)).spread.state, 'warn');
});

test('the days of commits are counted in the time zone of the program', () => {
  // 15:12 on 22 December and 01:39 on 23 December in India are 1 day in UTC.
  const list = ['2026-12-22T09:42:11Z', '2026-12-22T20:09:04Z'].map(d => commit(d, 'Add the panel of judges'));
  assert.equal(judgeCommits(list, { spreadDays: 3, timeZone: 'Asia/Kolkata' }).spread.state, 'warn');
  assert.equal(judgeCommits(list, { spreadDays: 3 }).spread.state, 'bad');
});

test('one-word commit messages are reported', () => {
  const list = ['fix', 'update', 'Add the login page', 'Write tests for the list of addresses'].map((m, i) => commit(new Date(Date.UTC(2026, 8, 1 + i * 5)).toISOString(), m));
  const r = judgeCommits(list).messages;
  assert.equal(r.state, 'bad');
  assert.match(r.detail, /2 of 4/);
});

test('the context file and tests are found, and no record of the work with the agent is asked for', () => {
  const t = judgeTree(['CLAUDE.md', 'src/app.js', 'test/app.test.js', 'docs/sessions/2026-09-01.md']);
  assert.deepEqual(t, { context: true, tests: true });
  assert.deepEqual(judgeTree(['src/app.js', 'README.md']), { context: false, tests: false });
});

test('the feedback explains each failed check and gives no grade', () => {
  const fb = feedbackFrom([{ key: 'public', state: 'ok' }, { key: 'context', state: 'ok' }, { key: 'tests', state: 'bad' }]);
  assert.match(fb, /Add tests/);
  assert.doesNotMatch(fb, /grade|score|mark/i);
});
