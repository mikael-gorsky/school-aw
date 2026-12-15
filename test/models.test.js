// The AI models pages (decisions of 10 December 2026): the model of each use,
// chosen only among tested models; the record of AI work; the benchmark
// started from the page, its history and its description.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { req, signInDev, db, stop, realFetch } from './helpers.js';
// Loaded after the helpers have set DATA_DIR to a throwaway folder: a static
// import would read the settings first and write into the real data folder.
const { config } = await import('../server/config.js');
const { modelFor } = await import('../server/aiuse.js');
const { startBench } = await import('../server/bench.js');
assert.ok(config.dataDir.includes('saw-test-data-'));

after(stop);
const teacher = await signInDev('teacher@example.com');

// A finished run with 1 tested model.
const benchDir = path.join(config.dataDir, 'bench');
fs.mkdirSync(benchDir, { recursive: true });
fs.writeFileSync(path.join(benchDir, '2026-12-09T20-00-00-000Z.json'), JSON.stringify({
  started: '2026-12-09T20:00:00.000Z', finished: '2026-12-09T20:05:00.000Z', budget: 1, spent: 0.02, judge: 'openai/gpt-6.1-terra',
  models: ['acme/tested-1'],
  questions: [{ id: 'c1', kind: 'concept', q: 'What is a context file?', expect: 'The file the agent reads first.' }],
  results: [{ model: 'acme/tested-1', answers: [{ id: 'c1', text: 'It is the file the agent reads first.', ms: 2000, cost: 0.001, fails: [], judge: { score: 5, invented: false, language_ok: true, note: 'Correct.' } }] }],
}));

test('only the teacher opens the AI models pages', async () => {
  const s = await signInDev('models.student@gmail.com');
  for (const p of ['/teacher/models', '/teacher/models/history', '/teacher/models/how']) {
    assert.equal((await req('GET', p, { jar: teacher.jar })).status, 200, p);
    assert.notEqual((await req('GET', p, { jar: s.jar })).status, 200, p);
  }
  const page = (await req('GET', '/teacher/models', { jar: teacher.jar })).text;
  for (const t of ['models in use', 'Teaching Assistant', 'Descriptions of files', 'AI work in the last 30 days', 'Start the benchmark', 'run the theagentic.work universal benchmark']) assert.ok(page.includes(t), t);
  assert.match((await req('GET', '/teacher/models/how', { jar: teacher.jar })).text, /15 questions of the kinds students ask/);
});

// A run after 10 December: 2 models answered every question, 1 did not.
const answer = (score, invented, cost) => ({ id: 'c1', text: 'An answer.', ms: 1000, cost, fails: [], judge: { score, invented, language_ok: true, note: '' } });
function writeRun(id, results) {
  fs.writeFileSync(path.join(benchDir, `${id}.json`), JSON.stringify({
    started: id.replace(/T(\d\d)-(\d\d)-(\d\d)-(\d+)Z/, 'T$1:$2:$3.$4Z'), finished: '2026-12-11T10:05:00.000Z', budget: 1, spent: 0.05, judge: 'openai/gpt-6.1-terra',
    models: results.map(r => r.model),
    questions: [{ id: 'c1', kind: 'concept', q: 'What is a context file?', expect: 'The file the agent reads first.' }],
    results,
  }));
}

test('there is no model picker: a model changes only by a decision after a benchmark', async () => {
  // The run of 9 December was decided in chat, so nothing waits.
  let page = (await req('GET', '/teacher/models', { jar: teacher.jar })).text;
  assert.doesNotMatch(page, /after the benchmark of/);
  // The page itself has no picker; the menu in the student-view bar is not one.
  assert.doesNotMatch(page.split('<main')[1], /<select/);
  assert.match(page, /A model changes only after a benchmark\. Run one below\./);
  assert.notEqual((await req('POST', '/teacher/models/use', { jar: teacher.jar, form: { use: 'helper', model: 'acme/tested-1' } })).status, 303);
  assert.equal(modelFor('helper'), 'openai/gpt-6-luna');

  writeRun('2026-12-11T10-00-00-000Z', [
    { model: 'acme/best', answers: [answer(5, false, 0.02)] },
    { model: 'acme/cheap', answers: [answer(4.5, false, 0.001)] },
    { model: 'acme/cheaper-but-weak', answers: [answer(4, false, 0.0001)] },
    { model: 'acme/broken', answers: [{ id: 'c1', error: 'OpenRouter answered 404' }] },
  ]);
  page = (await req('GET', '/teacher/models', { jar: teacher.jar })).text;
  assert.match(page, /after the benchmark of/);
  assert.match(page, /Recommended: <b class="mono">acme\/cheap<\/b>, the cheapest model that scored at least 4\.5 of 5 with at most 1 invented fact\./);
  assert.match(page, /<option value="acme\/cheap" selected>/);
  assert.doesNotMatch(page, /<option value="acme\/broken"/);
  // A model outside the run is refused; the rest is applied.
  await req('POST', '/teacher/models/decide', { jar: teacher.jar, form: { run: '2026-12-11T10-00-00-000Z', action: 'apply', model_helper: 'acme/cheap', model_tutor: 'acme/best', model_search: 'acme/elsewhere', model_themes: 'openai/gpt-6-luna', model_files: 'acme/cheap' } });
  assert.equal(modelFor('helper'), 'acme/cheap');
  assert.equal(modelFor('tutor'), 'acme/best');
  assert.equal(modelFor('search'), 'openai/gpt-6-luna');
  assert.equal(modelFor('themes'), 'openai/gpt-6-luna');
  assert.doesNotMatch((await req('GET', '/teacher/models', { jar: teacher.jar })).text, /after the benchmark of/);
  const run = (await req('GET', '/teacher/models/history/2026-12-11T10-00-00-000Z', { jar: teacher.jar })).text;
  assert.match(run, /You changed Teaching Assistant: openai\/gpt-6-luna → acme\/cheap; @tutor: openai\/gpt-6-luna → acme\/best; Descriptions of files: openai\/gpt-6-luna → acme\/cheap\./);

  // The next run: no model meets the rule, and the teacher keeps the models.
  writeRun('2026-12-12T10-00-00-000Z', [{ model: 'acme/weak', answers: [answer(3, false, 0.001)] }]);
  page = (await req('GET', '/teacher/models', { jar: teacher.jar })).text;
  assert.match(page, /No model in this benchmark meets the rule, so none is recommended\./);
  assert.match(page, /<option value="acme\/cheap" selected>acme\/cheap \(in use now\)<\/option>/);
  await req('POST', '/teacher/models/decide', { jar: teacher.jar, form: { run: '2026-12-12T10-00-00-000Z', action: 'keep', model_helper: 'acme/weak' } });
  assert.equal(modelFor('helper'), 'acme/cheap');
  assert.match((await req('GET', '/teacher/models/history/2026-12-12T10-00-00-000Z', { jar: teacher.jar })).text, /You kept the models in use\./);
});

test('each AI call is recorded with its use, model, cost and student, and counted on the page', async () => {
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => (String(url).startsWith('https://openrouter.ai/api')
    ? new Response(JSON.stringify({ model: JSON.parse(opts.body).model, choices: [{ message: { content: 'Module 1 is about agents.' }, finish_reason: 'stop' }], usage: { cost: 0.002 } }), { status: 200 })
    : realFetch(url, opts));
  try {
    await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'ai.count@gmail.com', institution: 'Test', code: 'ai-count', programme: 'ase' } });
    const s = await signInDev('ai.count@gmail.com');
    assert.equal((await req('POST', '/api/helper', { jar: s.jar, json: { turns: [{ role: 'user', text: 'What is module 1 about?' }] } })).status, 200);
  } finally { globalThis.fetch = original; }
  const c = db.get("SELECT * FROM ai_calls WHERE use = 'helper' ORDER BY id DESC LIMIT 1");
  assert.equal(c.model, 'acme/cheap');
  assert.equal(c.cost, 0.002);
  assert.equal(c.ok, 1);
  assert.equal(c.user_id, db.get("SELECT id FROM users WHERE email = 'ai.count@gmail.com'").id);
  const page = (await req('GET', '/teacher/models', { jar: teacher.jar })).text;
  assert.match(page, /<td>Teaching Assistant<\/td><td class="m">1<\/td><td class="m">1<\/td><td class="m">\$0\.00<\/td>/);
});

test('the history lists each run and opens its answers', async () => {
  const h = (await req('GET', '/teacher/models/history', { jar: teacher.jar })).text;
  assert.match(h, /acme\/tested-1[\s\S]*1 of 1[\s\S]*\$0\.02/);
  const r = await req('GET', '/teacher/models/history/2026-12-09T20-00-00-000Z', { jar: teacher.jar });
  assert.equal(r.status, 200);
  assert.match(r.text, /It is the file the agent reads first\./);
  assert.equal((await req('GET', '/teacher/models/history/2026-01-01T00-00-00-000Z', { jar: teacher.jar })).status, 404);
});

test('a benchmark starts only with valid model names and a budget of at most $5', () => {
  assert.match(startBench([], 1).error, /at least 1 model/);
  assert.match(startBench(['not a model'], 1).error, /as OpenRouter gives it/);
  assert.match(startBench(['acme/x'], 6).error, /between \$0\.01 and \$5/);
  assert.match(startBench(['acme/x'], 0).error, /between/);
});
