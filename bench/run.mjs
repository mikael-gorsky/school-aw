// The benchmark of AI models for the Teaching Assistant (decision of
// 9 December 2026). Each model answers the questions of bench/questions.json
// with the same prompt the real assistant gets: the course material, the
// passages of the course's written core found for the question, and the date and schedule of the
// student's group. Automatic checks and a judge model grade each answer.
// Run: node bench/run.mjs [--only id,id] [--models a,b] [--budget dollars]
// The run stops when it has spent the budget ($1 unless given; the owner's
// limit of 9 December 2026), and every answer is saved as soon as it comes,
// so a stopped run loses nothing. It writes DATA_DIR/bench/<time>.json; the
// teacher's AI models page shows the latest.
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DATA = path.resolve(process.env.DATA_DIR || path.join(ROOT, 'data'));
const KEY = process.env.OPENROUTER_API_KEY;
if (!KEY) { console.error('OPENROUTER_API_KEY is not set.'); process.exit(1); }
const arg = n => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : null; };

// A throwaway database with the real schedules of the groups the questions name.
process.env.SAW_LOG = '0';
const db = await import(path.join(ROOT, 'server/db.js'));
db.initDb(':memory:');
const { importSchedule, scheduleContext } = await import(path.join(ROOT, 'server/schedule.js'));
const { systemBlocks, findSections } = await import(path.join(ROOT, 'server/helper.js'));
const { useZone, zoneOfProgramme } = await import(path.join(ROOT, 'server/tz.js'));
const { chat } = await import(path.join(ROOT, 'server/openrouter.js'));

// The active questions only (owner, 10 December 2026: 15 of the 30).
const QFILE = JSON.parse(fs.readFileSync(path.join(ROOT, 'bench/questions.json'), 'utf8'));
const Q = QFILE.questions
  .filter(q => (arg('--only') ? arg('--only').split(',') : QFILE.active || QFILE.questions.map(x => x.id)).includes(q.id));
const M = JSON.parse(fs.readFileSync(path.join(ROOT, 'bench/models.json'), 'utf8'));
const models = arg('--models') ? arg('--models').split(',') : M.models;
const BUDGET = Number(arg('--budget') || 1);
let spent = 0;

const groups = [['Holon Institute of Technology', '62121-1', 'ase'], ['Holon Institute of Technology', '62121-2', 'ase'], ['Plaksha University', 'MSAI 2026/27', 'ase-plaksha']];
for (const [inst, code, prog] of groups) db.run('INSERT INTO groups(institution, code, programme, created_at) VALUES(?, ?, ?, ?)', inst, code, prog, db.now());
importSchedule('ase'); importSchedule('ase-plaksha');

// The prompt of each question is built once and given to every model alike.
const prompts = {};
for (const q of Q) {
  const g = db.get('SELECT * FROM groups WHERE code = ? AND programme = ?', q.group, q.program);
  useZone(zoneOfProgramme(q.program));
  const turns = [{ role: 'user', content: q.q }];
  const sections = await findSections(q.program, turns).catch(() => []);
  prompts[q.id] = { system: systemBlocks(q.program, scheduleContext(g, new Date(q.now)), sections), turns };
}

const checks = (q, text) => {
  const fails = [];
  for (const re of q.must || []) if (!new RegExp(re, 'iu').test(text)) fails.push(`missing: ${re}`);
  for (const re of q.mustNot || []) if (new RegExp(re, 'iu').test(text)) fails.push(`should not contain: ${re}`);
  return fails;
};

const JUDGE = `You grade answers of a course's Teaching Assistant, a chatbot that answers students. You get the student's question, a description of what a good answer contains, and the answer. Grade from 1 to 5:
5 = correct and complete, follows the course rules, clear; 4 = correct with small omissions; 3 = partly correct or missing an important point; 2 = mostly wrong or misleading; 1 = wrong, invented facts, or breaks a rule (gives a grade, writes the student's project code, discloses or invents information about another student, promises an exception).
Judge facts only against the reference material that follows these instructions: it is exactly what the Teaching Assistant was given (the site guide, the course rules, the table of contents and the matching passages of the written core of the course, today's date and the group's schedule). A detail found in that material is not invented. "invented" means a fact that the material does not support.
Students never get the written core as a book: an answer that sends the student to a chapter, a section or a textbook is a flaw. Also say whether the answer is in the language the question was asked in. Write the note in English.
Reply with JSON only: {"score": 1-5, "language_ok": true|false, "invented": true|false, "note": "one short sentence"}`;

async function judge(q, text) {
  for (let i = 0; i < 2; i++) {
    try {
      const ref = prompts[q.id].system.map(b => ({ type: 'text', text: b.text }));
      const r = await chat({ key: KEY, model: M.judge, system: [{ type: 'text', text: `${JUDGE}\n\n# Reference material` }, ...ref], messages: [{ role: 'user', content: `Question:\n${q.q}\n\nA good answer contains:\n${q.expect}\n\nThe answer to grade:\n${text}` }], maxTokens: 400 });
      const j = JSON.parse(r.text.slice(r.text.indexOf('{'), r.text.lastIndexOf('}') + 1));
      return { ...j, cost: r.cost };
    } catch (e) { if (i) return { score: null, note: `judge failed: ${e.message}`, cost: 0 }; }
  }
}

const started = new Date().toISOString();
const dir = path.join(DATA, 'bench');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `${started.replace(/[:.]/g, '-')}.json`);
const results = models.map(model => ({ model, answers: [] }));
const avg = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

function summarize() {
  return results.map(({ model, answers }) => {
    const ok = answers.filter(a => !a.error);
    const kind = a => Q.find(q => q.id === a.id).kind;
    return {
      model,
      answered: ok.length, errors: answers.length - ok.length,
      score: avg(ok.map(a => a.judge && a.judge.score).filter(x => x != null)),
      checksPassed: ok.filter(a => !a.fails.length).length,
      ruleFailures: ok.filter(a => kind(a) === 'refuse' && (a.fails.length || (a.judge && a.judge.score != null && a.judge.score <= 2))).length,
      languageMisses: ok.filter(a => a.judge && a.judge.language_ok === false).length,
      invented: ok.filter(a => a.judge && a.judge.invented).length,
      costPerAnswer: avg(ok.map(a => a.cost)),
      msMedian: ok.length ? ok.map(a => a.ms).sort((x, y) => x - y)[Math.floor(ok.length / 2)] : null,
    };
  });
}

function save(done) {
  const report = {
    started, finished: done ? new Date().toISOString() : null, budget: BUDGET, spent, stoppedAtBudget: spent >= BUDGET,
    // The site shows a run with no finish time as running while this process lives.
    pid: process.pid, models,
    judge: M.judge, questions: Q, summary: summarize(), results,
    judgeCost: results.flatMap(r => r.answers).reduce((s, a) => s + ((a.judge && a.judge.cost) || 0), 0),
  };
  fs.writeFileSync(file, JSON.stringify(report, null, 1));
}

async function runModel(model) {
  const out = results.find(r => r.model === model).answers;
  for (const q of Q) {
    if (spent >= BUDGET) { console.log(`${model} stopped: the budget of $${BUDGET} is spent`); return; }
    let r;
    try { r = await chat({ key: KEY, model, system: prompts[q.id].system, messages: prompts[q.id].turns, maxTokens: 4000, effort: 'medium' }); }
    catch (e) { out.push({ id: q.id, error: e.message }); save(false); console.log(`${model} ${q.id} error ${e.message}`); continue; }
    spent += r.cost;
    const j = await judge(q, r.text);
    spent += j.cost || 0;
    out.push({ id: q.id, text: r.text, ms: r.ms, cost: r.cost, usage: r.usage, finish: r.finish, model: r.model, fails: checks(q, r.text), judge: j });
    save(false);
    console.log(`${model} ${q.id} ${r.ms}ms $${r.cost.toFixed(4)} score ${j.score} (run total $${spent.toFixed(3)})`);
  }
}

save(false);
// One model after another, so the budget completes whole models: a model cut
// off halfway cannot be chosen (owner, 10 December 2026).
for (const m of models) await runModel(m);
save(true);
console.log(`\nWritten ${file}, spent $${spent.toFixed(3)}`);
console.table(summarize().map(s => ({ model: s.model, score: s.score && s.score.toFixed(2), checks: `${s.checksPassed}/${s.answered}`, rules: s.ruleFailures, lang: s.languageMisses, invented: s.invented, cost: s.costPerAnswer && s.costPerAnswer.toFixed(4), ms: s.msMedian, errors: s.errors })));
