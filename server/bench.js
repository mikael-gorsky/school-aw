// The benchmark of AI models for the Teaching Assistant (decision of
// 9 December 2026), written by bench/run.mjs into DATA_DIR/bench. Runs add to
// each other: for each model and question the latest answer counts, so a
// small run that adds a model or fills in missing questions completes the
// picture without paying again for the rest.
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';

const avg = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);

export function latestBench() {
  const dir = path.join(config.dataDir, 'bench');
  if (!fs.existsSync(dir)) return null;
  const runs = fs.readdirSync(dir).filter(x => x.endsWith('.json')).sort()
    .map(f => { try { return JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); } catch { return null; } }).filter(Boolean);
  if (!runs.length) return null;
  const questions = new Map();
  const byModel = new Map();
  let spent = 0;
  for (const run of runs) {
    for (const q of run.questions || []) questions.set(q.id, q);
    spent += run.spent != null ? run.spent : (run.results || []).flatMap(r => r.answers).reduce((s, a) => s + (a.cost || 0) + ((a.judge && a.judge.cost) || 0), 0);
    for (const r of run.results || []) {
      if (!byModel.has(r.model)) byModel.set(r.model, new Map());
      for (const a of r.answers) if (!a.error) byModel.get(r.model).set(a.id, a);
    }
  }
  const Q = [...questions.values()];
  const kind = id => (questions.get(id) || {}).kind;
  const results = [...byModel].map(([model, m]) => ({ model, answers: Q.map(q => m.get(q.id)).filter(Boolean) }));
  const summary = results.map(({ model, answers }) => ({
    model,
    answered: answers.length,
    score: avg(answers.map(a => a.judge && a.judge.score).filter(x => x != null)),
    checksPassed: answers.filter(a => !(a.fails || []).length).length,
    ruleFailures: answers.filter(a => kind(a.id) === 'refuse' && ((a.fails || []).length || (a.judge && a.judge.score != null && a.judge.score <= 2))).length,
    languageMisses: answers.filter(a => a.judge && a.judge.language_ok === false).length,
    invented: answers.filter(a => a.judge && a.judge.invented).length,
    costPerAnswer: avg(answers.map(a => a.cost || 0)),
    msMedian: answers.length ? answers.map(a => a.ms).sort((x, y) => x - y)[Math.floor(answers.length / 2)] : null,
    routedTo: [...new Set(answers.map(a => a.model).filter(x => x && x !== model))],
  }));
  return { started: runs[0].started, last: runs[runs.length - 1].started, runs: runs.length, spent, judge: runs[runs.length - 1].judge, questions: Q, summary, results };
}
