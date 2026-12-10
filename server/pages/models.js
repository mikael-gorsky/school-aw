// The AI models pages of the teacher (decisions of 10 December 2026): the
// model of each use and its change, the work of the AI in the last 30 days,
// the spending limit, and the benchmark, started from here; with sub-pages for
// the history of runs and for how the benchmark works.
import fs from 'node:fs';
import path from 'node:path';
import { esc, head, fmtDate, fmtDay } from '../html.js';
import { USES, modelFor, modelSince, workLast30 } from '../aiuse.js';
import { latestBench, benchRuns, benchRun, runningBench, BUDGET_MAX, recommend, completeModels, runAwaitingDecision, decisionOf, RULE } from '../bench.js';
import { aiCard } from './teacher.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const benchFile = f => JSON.parse(fs.readFileSync(path.join(ROOT, 'bench', f), 'utf8'));
// The questions a run asks now (15 of the 30 since 10 December 2026).
const activeQuestions = () => { const f = benchFile('questions.json'); return f.questions.filter(q => !f.active || f.active.includes(q.id)); };
const usd = v => (v == null ? '–' : v < 0.01 ? `$${v.toFixed(4)}` : `$${v.toFixed(3)}`);
const KIND_NAME = { concept: 'course concepts', schedule: 'schedule', rules: 'rules', refuse: 'must refuse or pass to you', hebrew: 'in Hebrew', plaksha: 'Plaksha student' };
const NOTE = '<p class="note">Judge score: the average grade from 1 to 5. Checks passed: answers that contain every required item and nothing forbidden. Rule failures: answers that gave a grade, wrote project code, spoke about another student or promised an exception. Time per answer: the middle value.</p>';

export const BENCH_NAME = 'theagentic.work universal benchmark';

// After a run, the teacher applies its recommendation, chooses other models
// of the run, or keeps the models in use (owner, 10 December 2026). The same
// recommended model is preselected for every use: the benchmark tests the
// questions students ask, which the other uses do not need tested apart.
function decisionCard(run) {
  const rec = recommend(run);
  const complete = completeModels(run);
  const rows = USES.map(u => {
    const cur = modelFor(u.key);
    const pick = rec ? rec.model : cur;
    const opts = [...(complete.some(s => s.model === cur) ? [] : [{ model: cur, current: true }]), ...complete]
      .map(s => `<option value="${esc(s.model)}"${s.model === pick ? ' selected' : ''}>${esc(s.current ? `${s.model} (in use now)` : `${s.model} · ${s.score == null ? '–' : s.score.toFixed(2)} of 5 · ${usd(s.costPerAnswer)}`)}</option>`).join('');
    return `<tr><td>${esc(u.label)}</td><td class="mono" style="font-size:13.5px">${esc(cur)}</td><td><label class="sr" for="d-${u.key}">model for ${esc(u.label)}</label><select class="inp" id="d-${u.key}" name="model_${u.key}" style="min-height:38px;max-width:440px">${opts}</select></td></tr>`;
  }).join('');
  const why = rec
    ? `Recommended: <b class="mono">${esc(rec.model)}</b>, the cheapest model that scored at least ${RULE.minScore} of 5 with at most ${RULE.maxInvented} invented fact.`
    : 'No model in this benchmark meets the rule, so none is recommended.';
  return `<form method="post" action="/teacher/models/decide" class="card hl section"><input type="hidden" name="run" value="${esc(run.id)}"><p class="ch">after the benchmark of ${esc(fmtDay(run.started))} <a class="r" href="/teacher/models/history/${encodeURIComponent(run.id)}">the results</a></p>
    <p class="fg2" style="margin:0 0 12px">${why}</p>
    <div class="scroll"><table class="tbl" style="min-width:760px"><thead><tr><th>use</th><th>in use now</th><th>after this benchmark</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="row" style="margin-top:14px"><button class="btn pri" name="action" value="apply">Apply</button><button class="btn out" name="action" value="keep">Keep the models in use</button></div></form>`;
}

// What the teacher decided on a run, for its page in the history.
function decisionText(d) {
  if (!d) return '';
  const changed = (d.changes || []).map(c => `${esc(USES.find(u => u.key === c.use).label)}: ${esc(c.from)} → ${esc(c.to)}`);
  return `<div class="card section"><p class="ch">your decision <span class="r">${esc(fmtDay(d.at))}</span></p><p class="fg2" style="margin:0">${d.action === 'keep' || !changed.length ? 'You kept the models in use.' : `You changed ${changed.join('; ')}.`}</p></div>`;
}

function resultsTable(summary) {
  const sorted = [...summary].sort((x, y) => (y.score || 0) - (x.score || 0));
  return `<div class="card" style="padding:6px 0"><div class="scroll"><table class="tbl" style="min-width:900px"><thead><tr><th>model</th><th>judge score</th><th>checks passed</th><th>rule failures</th><th>wrong language</th><th>invented facts</th><th>cost per answer</th><th>time per answer</th></tr></thead><tbody>${sorted.map(s => `<tr><td class="mono" style="font-size:13.5px">${esc(s.model)}${s.routedTo && s.routedTo.length ? `<span class="small" style="display:block;font-family:var(--sans)">chose ${esc(s.routedTo.join(', '))}</span>` : ''}</td><td class="m"><b>${s.score == null ? '–' : s.score.toFixed(2)}</b> of 5</td><td class="m">${s.checksPassed} of ${s.answered}</td><td class="m">${s.ruleFailures}</td><td class="m">${s.languageMisses}</td><td class="m">${s.invented}</td><td class="m">${usd(s.costPerAnswer)}</td><td class="m">${s.msMedian == null ? '–' : `${(s.msMedian / 1000).toFixed(1)} s`}</td></tr>`).join('')}</tbody></table></div></div>`;
}

export function tModels() {
  const tested = (latestBench() || { summary: [] }).summary;
  const inUse = USES.map(u => `<tr><td>${esc(u.label)}</td><td class="mono" style="font-size:13.5px">${esc(modelFor(u.key))}</td><td class="m">${esc(fmtDay(modelSince(u.key)))}</td></tr>`).join('');
  const awaiting = runAwaitingDecision();
  const work = workLast30().map(w => `<tr><td>${esc(w.label)}</td><td class="m">${w.calls}</td><td class="m">${w.key === 'themes' || w.key === 'files' ? '–' : w.students}</td><td class="m">$${w.cost.toFixed(2)}</td><td class="m">${w.msMedian == null ? '–' : `${(w.msMedian / 1000).toFixed(1)} s`}</td><td class="m">${w.failed}</td></tr>`).join('');

  const running = runningBench();
  const nQ = activeQuestions().length;
  let bench;
  if (running) {
    bench = `<div class="card section" data-bench-running><p class="ch">run the ${BENCH_NAME} <span class="r">running</span></p><p class="fg2" style="margin:0">Running: ${running.answered} of ${running.expected} answers, $${running.spent.toFixed(2)} spent.</p></div>`;
  } else {
    const last = benchFile('models.json').models;
    const used = [...new Set(USES.map(u => modelFor(u.key)))];
    const all = [...new Set([...used, ...last, ...tested.map(s => s.model)])];
    bench = `<form method="post" action="/teacher/models/bench" class="card section"><p class="ch">run the ${BENCH_NAME}</p>
      <div class="row" style="gap:6px 10px">${all.map((m, i) => `<label class="tog"><input type="checkbox" name="models" value="${esc(m)}"${used.includes(m) ? ' checked' : ''}><span class="mono" style="font-size:13.5px">${esc(m)}</span></label>`).join('')}</div>
      <div class="row" style="margin-top:14px;gap:12px 20px;align-items:flex-end"><div style="flex:1 1 320px"><label class="f" for="bo">another OpenRouter model</label><input class="inp" id="bo" name="other" maxlength="120" placeholder="for example openai/gpt-6-luna"></div>
      <div><label class="f" for="bb">budget, in dollars</label><input class="inp" id="bb" name="budget" type="number" min="0.01" max="${BUDGET_MAX}" step="0.01" value="1" style="width:120px"></div>
      <button class="btn pri" type="submit">Start the benchmark</button></div>
      <p class="note">Each model answers the same ${nQ} questions that students might ask, and a judge model grades the answers. <a href="/teacher/models/how">How the benchmark works</a></p></form>`;
  }
  const b = latestBench();
  const lastCard = b ? `<div class="section"><div class="sechead"><h2 class="h2">The last benchmark</h2></div>${resultsTable(b.summary)}${NOTE}<p style="margin:10px 0 0"><a href="/teacher/models/history">Every benchmark and every answer</a></p></div>` : '';

  return `<div class="wrap page">${head('analyst --models', 'AI models', 'The models that run the AI on the site, what they do and what they cost. A model changes only after a benchmark.')}
   ${awaiting ? decisionCard(awaiting) : ''}
   <div class="card section" style="padding:6px 0"><p class="ch" style="padding:12px 20px 0">models in use</p><div class="scroll"><table class="tbl" style="min-width:560px"><thead><tr><th>use</th><th>model</th><th>since</th></tr></thead><tbody>${inUse}</tbody></table></div><p class="note" style="padding:0 20px 8px">A model changes only after a benchmark. Run one below.</p></div>
   <div class="card section" style="padding:6px 0"><p class="ch" style="padding:12px 20px 0">AI work in the last 30 days</p><div class="scroll"><table class="tbl" style="min-width:700px"><thead><tr><th>use</th><th>questions</th><th>students</th><th>cost</th><th>time per answer</th><th>failed</th></tr></thead><tbody>${work}</tbody></table></div></div>
   ${aiCard()}
   ${bench}
   ${lastCard}</div>`;
}

export function tModelsHistory() {
  const rows = benchRuns().map(r => `<tr><td class="m">${esc(fmtDate(r.started))}</td><td class="mono" style="font-size:13px">${r.models.map(esc).join('<br>')}</td><td class="m">${r.answered} of ${r.expected}${r.running ? ' · running' : ''}</td><td class="m">$${r.spent.toFixed(2)}</td><td><a class="btn sec" style="min-height:36px;font-size:14px" href="/teacher/models/history/${encodeURIComponent(r.id)}">Open</a></td></tr>`).join('');
  return `<div class="wrap page"><p style="margin:0 0 8px"><a href="/teacher/models">AI models</a></p>${head('analyst --models', 'Benchmark history', "Every benchmark run, newest first. Open one to see each model's answers and the judge's notes.")}
   <div class="card section" style="padding:6px 0"><div class="scroll"><table class="tbl" style="min-width:700px"><thead><tr><th>date</th><th>models</th><th>answers</th><th>cost</th><th></th></tr></thead><tbody>${rows || '<tr><td colspan="5">No benchmark has been run yet.</td></tr>'}</tbody></table></div></div></div>`;
}

export function tModelsRun(id) {
  const b = benchRun(id);
  if (!b) return null;
  const sorted = [...b.summary].sort((x, y) => (y.score || 0) - (x.score || 0));
  const byQ = b.questions.map(q => {
    const rows = sorted.map(s => {
      const a = b.results.find(r => r.model === s.model).answers.find(x => x.id === q.id);
      if (!a) return '';
      return `<details style="margin:6px 0"><summary class="fg2" style="font-size:14.5px"><span class="mono">${esc(s.model)}</span> · score ${a.judge && a.judge.score != null ? a.judge.score : '–'}${a.fails && a.fails.length ? ` · ${a.fails.length} check${a.fails.length > 1 ? 's' : ''} failed` : ''}</summary><p class="small" style="margin:8px 0">${esc((a.judge && a.judge.note) || '')}</p><div class="fg2" style="white-space:pre-wrap;font-size:14px;border-left:2px solid var(--line2);padding-left:12px">${esc(a.text)}</div></details>`;
    }).join('');
    return rows ? `<div class="card"><p class="ch">${esc(q.id)} · ${esc(KIND_NAME[q.kind] || q.kind)}</p><p style="margin:0 0 6px;font-weight:700">${esc(q.q)}</p><p class="small" style="margin:0 0 8px">A good answer: ${esc(q.expect)}</p>${rows}</div>` : '';
  }).join('');
  return `<div class="wrap page"><p style="margin:0 0 8px"><a href="/teacher/models/history">Benchmark history</a></p>${head('analyst --models', `Benchmark of ${esc(fmtDate(b.started))}`, `${b.models.length} models, ${b.questions.length} questions each, graded by ${esc(b.judge || '')}. It cost $${b.spent.toFixed(2)}.`)}
   ${decisionText(decisionOf(id))}
   <div class="section">${resultsTable(b.summary)}${NOTE}</div>
   <div class="section"><h2 class="h2">Every answer, by question</h2><div class="stack" style="gap:12px">${byQ}</div></div></div>`;
}

export function tModelsHow() {
  const Q = activeQuestions();
  const n = k => Q.filter(q => q.kind === k).length;
  const judge = benchFile('models.json').judge;
  const p = (t, s) => `<p class="fg2" style="margin:0 0 14px"><b>${t}</b> ${s}</p>`;
  return `<div class="wrap page"><p style="margin:0 0 8px"><a href="/teacher/models">AI models</a></p>${head('analyst --models', `How the ${BENCH_NAME} works`, `The ${BENCH_NAME} checks how well a model would answer your students before it answers them.`)}
   <div class="card section">
   ${p('The questions.', `${Q.length} questions of the kinds students ask: what a course term means, what is due and when, what the rules say, questions the assistant must refuse or pass to you (a grade, someone else's work, an exception), ${n('hebrew')} in Hebrew and ${n('plaksha')} from a Plaksha student. Each question comes with what a good answer contains.`)}
   ${p('The answers.', "Each model gets exactly what the Teaching Assistant gets: the site guide, the course rules, the passages of the course's written core that match the question, today's date and the group's schedule.")}
   ${p('The grades.', `The site checks each answer for words it must or must not contain. A judge model, ${esc(judge)}, then grades it from 1 to 5 against the same material. The judge does not know which model wrote the answer. It marks invented facts, broken rules and answers in the wrong language.`)}
   ${p('The cost.', 'Each answer and each grade is paid for through OpenRouter. The run stops when it reaches its budget.')}
   </div></div>`;
}
