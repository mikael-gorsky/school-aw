// The benchmark of AI models (decisions of 9 and 10 December 2026), written by
// bench/run.mjs into DATA_DIR/bench, one file per run. The teacher starts a
// run from the AI models page. Runs add to each other: for each model and
// question the latest answer counts, so a small run that adds a model
// completes the picture without paying again for the rest.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { config } from './config.js';
import { setting as settingOf, setSetting as setSettingOf } from './db.js';

const avg = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const dir = () => path.join(config.dataDir, 'bench');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export const MODEL_RE = /^[a-z0-9][a-z0-9._-]*\/[a-z0-9][a-z0-9._:-]*$/i;
export const BUDGET_MAX = 5;

function readRuns() {
  if (!fs.existsSync(dir())) return [];
  return fs.readdirSync(dir()).filter(x => x.endsWith('.json')).sort().map(f => {
    try { return { id: f.replace(/\.json$/, ''), ...JSON.parse(fs.readFileSync(path.join(dir(), f), 'utf8')) }; } catch { return null; }
  }).filter(Boolean);
}

const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };
export const isRunning = r => !r.finished && r.pid && alive(r.pid);

// The table of results of one or several runs.
function combine(runs) {
  const questions = new Map();
  const byModel = new Map();
  let spent = 0;
  for (const run of runs) {
    for (const q of run.questions || []) questions.set(q.id, q);
    spent += run.spent != null ? run.spent : (run.results || []).flatMap(r => r.answers).reduce((s, a) => s + (a.cost || 0) + ((a.judge && a.judge.cost) || 0), 0);
    for (const r of run.results || []) {
      if (!byModel.has(r.model)) byModel.set(r.model, { answers: new Map(), errors: 0 });
      for (const a of r.answers) {
        if (a.error) byModel.get(r.model).errors++;
        else byModel.get(r.model).answers.set(a.id, a);
      }
    }
  }
  const Q = [...questions.values()];
  const kind = id => (questions.get(id) || {}).kind;
  const results = [...byModel].map(([model, m]) => ({ model, errors: m.errors, answers: Q.map(q => m.answers.get(q.id)).filter(Boolean) }));
  const summary = results.map(({ model, answers, errors }) => ({
    model,
    answered: answers.length,
    errors,
    score: avg(answers.map(a => a.judge && a.judge.score).filter(x => x != null)),
    checksPassed: answers.filter(a => !(a.fails || []).length).length,
    ruleFailures: answers.filter(a => kind(a.id) === 'refuse' && ((a.fails || []).length || (a.judge && a.judge.score != null && a.judge.score <= 2))).length,
    languageMisses: answers.filter(a => a.judge && a.judge.language_ok === false).length,
    invented: answers.filter(a => a.judge && a.judge.invented).length,
    costPerAnswer: answers.length ? avg(answers.map(a => a.cost || 0)) : null,
    msMedian: answers.length ? answers.map(a => a.ms).sort((x, y) => x - y)[Math.floor(answers.length / 2)] : null,
    routedTo: [...new Set(answers.map(a => a.model).filter(x => x && x !== model))],
  }));
  return { questions: Q, spent, summary, results, judge: runs.length ? runs[runs.length - 1].judge : null };
}

// The latest result of each model, over all runs.
export function latestBench() {
  const runs = readRuns().filter(r => !isRunning(r));
  if (!runs.length) return null;
  return { started: runs[0].started, last: runs[runs.length - 1].started, runs: runs.length, ...combine(runs) };
}

// Every run, newest first, with what it cost and how far it got.
export function benchRuns() {
  return readRuns().reverse().map(r => {
    const answers = (r.results || []).flatMap(x => x.answers);
    const models = r.models || (r.results || []).map(x => x.model);
    return {
      id: r.id, started: r.started, finished: r.finished, running: isRunning(r), stoppedAtBudget: r.stoppedAtBudget,
      // The first run (9 December 2026) did not save its total; its answers carry the costs.
      models, budget: r.budget, spent: r.spent != null ? r.spent : answers.reduce((s, a) => s + (a.cost || 0) + ((a.judge && a.judge.cost) || 0), 0),
      answered: answers.length, expected: models.length * (r.questions || []).length,
    };
  });
}

export function benchRun(id) {
  const r = readRuns().find(x => x.id === id);
  return r ? { ...benchRuns().find(x => x.id === id), ...combine([r]) } : null;
}

export const runningBench = () => benchRuns().find(r => r.running) || null;

// Starts a run in its own process, so the site keeps answering meanwhile.
export function startBench(models, budget) {
  if (runningBench()) return { error: 'A benchmark is already running.' };
  models = [...new Set(models.map(m => String(m).trim()).filter(Boolean))];
  if (!models.length) return { error: 'Choose at least 1 model.' };
  if (models.some(m => !MODEL_RE.test(m))) return { error: 'Write the model name as OpenRouter gives it, for example openai/gpt-6-luna.' };
  budget = Number(budget);
  if (!(budget > 0 && budget <= BUDGET_MAX)) return { error: `The budget must be between $0.01 and $${BUDGET_MAX}.` };
  if (!config.openrouterKey) return { error: 'OPENROUTER_API_KEY is not set in the pod.' };
  const child = spawn(process.execPath, ['--no-warnings', path.join(ROOT, 'bench/run.mjs'), '--models', models.join(','), '--budget', String(budget)], {
    cwd: ROOT, env: { ...process.env, DATA_DIR: config.dataDir }, detached: true, stdio: 'ignore',
  });
  child.unref();
  return { ok: true };
}

// ---------- after a run: the recommendation and the teacher's decision ----------
// A model changes only after a benchmark, by the teacher's decision on its
// result (owner, 10 December 2026). The rule of the recommendation: the
// cheapest model that scored at least 4.5 of 5 with at most 1 invented fact,
// among the models that answered every question of the run.
export const RULE = { minScore: 4.5, maxInvented: 1 };
export const completeModels = run => run.summary.filter(s => s.answered === run.questions.length && s.answered > 0);
export function recommend(run) {
  return completeModels(run)
    .filter(s => s.score != null && s.score >= RULE.minScore && s.invented <= RULE.maxInvented)
    .sort((a, b) => a.costPerAnswer - b.costPerAnswer)[0] || null;
}

// Runs before 10 December 2026 were decided in chat: the owner chose
// openai/gpt-6-luna for every use.
const DECIDED_BEFORE = '2026-12-10';
export function decisionOf(id) {
  try { return JSON.parse(settingOf(`bench_decision:${id}`, '')); } catch { return null; }
}
// The newest finished run, if the teacher has not decided on it yet.
export function runAwaitingDecision() {
  const r = benchRuns().find(x => !x.running);
  if (!r || r.id < DECIDED_BEFORE || decisionOf(r.id)) return null;
  return benchRun(r.id);
}
export function recordDecision(id, decision) {
  setSettingOf(`bench_decision:${id}`, JSON.stringify({ ...decision, at: new Date().toISOString() }));
}
