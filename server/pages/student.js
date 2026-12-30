// The student side: My program, the 4 sections and My progress.
// Each page has a general form for visitors, with example screens that cannot
// be used, and a form with the student's own data (decision of 31 October 2026).
import { esc, pad, I, stat, ag, agS, head, squares, exFrame, steps, signStrip, tiles, hbars, chart, fmtDate } from '../html.js';
import { programme, moduleContent, moduleTitle, hasExam, lessonTitle, lessonModules, questionnaire, words } from '../content.js';
import { setting, all, get } from '../db.js';
import { aiAvailable } from '../ai.js';
import * as M from '../model.js';
import * as Q from '../quiz.js';
import * as F from '../files.js';
import { lessonPhase, dayLabel, timeLabel, israelToIso } from '../schedule.js';
import { zoneName, zoneOfProgramme } from '../tz.js';

const signedIn = ctx => ctx.role === 'student' || ctx.role === 'demo';
// The word for a meeting of the course in the student's program: "session" at
// Plaksha, "class" elsewhere and for visitors (decision of 13 December 2026).
const W = ctx => words(ctx && ctx.group ? ctx.group.programme : 'ase');
export const HELPED = ['Quizzes', 'Examples', 'Slides', 'Pace', 'Questions and answers'];
export const BLOCKED = ['Too fast', 'Too slow', 'Unclear slides', 'Sound or video', 'Too much at once'];

// ---------- building blocks used for real data and for examples ----------
export function pulseMarkup(d) {
  const w = d.w || words();
  if (d.mine) return `<div class="card hl"><p class="ch">rate ${w.one} ${d.lessonNo} <span class="r">@analyst</span></p><p class="status" style="font-size:16px"><span style="color:var(--accent)">${I.check}</span>Thank you. Your rating of ${d.mine.rating} is recorded.</p><p class="note">Ratings never affect grades.</p></div>`;
  const id = d.idPrefix || 'p';
  const radios = [1, 2, 3, 4, 5].map(n => `<label><input type="radio" name="rating" value="${n}" required${d.sample && d.sample.r === n ? ' checked' : ''}><span>${n}</span></label>`).join('');
  const tog = (name, list, chosen) => list.map(h => `<label class="tog"><input type="checkbox" name="${name}" value="${esc(h)}"${chosen && chosen.includes(h) ? ' checked' : ''}><span>${esc(h)}</span></label>`).join('');
  return `<form method="post" action="/class/rate" class="card"><input type="hidden" name="lesson" value="${d.lessonId || ''}"><p class="ch">rate ${w.one} ${d.lessonNo} <span class="r">@analyst</span></p><h3 class="h3">How was ${w.one} ${d.lessonNo}, ${esc(d.moduleTitle)}?</h3>
   <div class="scale" role="radiogroup" aria-label="Rating from 1 to 5" style="margin-top:12px">${radios}</div><div class="scale-lbl"><span>poor</span><span>excellent</span></div>
   <p class="mono small" style="margin:18px 0 8px">what helped you most</p><div class="row">${tog('helped', HELPED, d.sample && d.sample.helped)}</div>
   <p class="mono small" style="margin:16px 0 8px">what got in the way</p><div class="row">${tog('blocked', BLOCKED, d.sample && d.sample.blocked)}</div>
   <label class="f" for="${id}c" style="margin-top:18px">comment (optional)</label><textarea class="inp" id="${id}c" name="comment" rows="2" maxlength="1000" placeholder="One sentence is enough."></textarea>
   <div class="row" style="margin-top:14px"><button type="submit" class="btn pri">Send rating</button><span class="small">Never affects grades.</span></div></form>`;
}

function surveyMarkup(s) {
  const scale = (name, n = 5, from = 1) => `<div class="scale${n === 11 ? ' s11' : ''}" role="radiogroup">${Array.from({ length: n }, (_, i) => i + from).map(v => `<label><input type="radio" name="${name}" value="${v}" required><span>${v}</span></label>`).join('')}</div>`;
  return `<form method="post" action="/survey" class="card hl"><input type="hidden" name="survey" value="${s.id}"><p class="ch">${esc(s.label)} <span class="r">@analyst</span></p>
   <h3 class="h3">How is the course going for you?</h3><p class="small" style="margin:0 0 12px">Rate each line from 1 (poor) to 5 (excellent). Your answers never affect grades.</p>
   <div class="survey-row"><span class="fg2" style="font-weight:700">The course overall</span>${scale('overall')}</div>
   ${M.DIMENSIONS.map(([k, l]) => `<div class="survey-row"><span class="fg2">${l}</span>${scale(k)}</div>`).join('')}
   <p class="fg2" style="margin:16px 0 8px;font-weight:700">How likely are you to recommend this course to a friend or colleague? (0 to 10)</p>${scale('recommend', 11, 0)}
   <div class="row" style="margin-top:16px"><button type="submit" class="btn pri">Send survey</button></div></form>`;
}

export function tutorMarkup(d) {
  const w = d.w || words();
  const sample = d.sample ? `<div class="bubble-me">Does my repository have to be public?</div><div class="bubble-ag"><p class="agent" style="margin:0 0 6px">@tutor</p><div class="b">Yes. Only the content of a public GitHub repository is graded, and until the repository is public the grade is a fail. You may open a separate GitHub account for the course. <span class="chip" style="margin-top:8px">source: Projects</span></div></div>` : '';
  const off = !d.sample && !aiAvailable() ? '<p class="note" style="margin:0">The tutor is not connected yet. Questions about the rules can go to your teacher through the Contact us page.</p>' : '';
  return `<div class="card" style="display:flex;flex-direction:column;gap:14px"><p class="ch" style="margin:0">ask the tutor <span class="r" data-tutor-left>questions left today: ${d.left} of 20</span></p>
   <div style="display:flex;flex-direction:column;gap:14px" data-tutor-log>${sample}</div>${off}
   <form data-tutor style="display:flex;gap:8px;align-items:flex-end"><label class="sr" for="${d.id}">Your question</label><input class="inp" id="${d.id}" name="question" maxlength="1500" placeholder="Ask about the rules, the ${w.many} or the site"${!d.sample && !aiAvailable() ? ' disabled' : ''}><button class="btn pri" type="submit"${!d.sample && !aiAvailable() ? ' disabled' : ''}>Ask</button></form>
   <p class="small" style="font-size:13px;margin:0">Do not write personal matters here. Questions go to the AI service without your name or email address.</p></div>`;
}

export function checkLogMarkup(c) {
  const lbl = { ok: 'passed', warn: 'warning', bad: 'failed', skip: 'not checked' };
  const results = typeof c.results === 'string' ? JSON.parse(c.results) : c.results;
  return `<div class="card" style="padding:0;overflow:hidden"><div class="row" style="justify-content:space-between;padding:14px 20px;border-bottom:1px solid var(--line)"><span class="mono small">check.log · ${c.at ? esc(fmtDate(c.at)) : '[date, time]'} · @reviewer</span><span class="row" style="gap:8px">${stat('ok', `${c.passed} passed`)}${c.warnings ? stat('warn', `${c.warnings} warning${c.warnings > 1 ? 's' : ''}`) : ''}${c.failed ? stat('bad', `${c.failed} failed`) : ''}</span></div>
   ${results.map(r => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;gap:14px;padding:14px 20px;border-bottom:1px solid var(--line2)"><span style="flex:0 0 auto">${stat(r.state, lbl[r.state])}</span><div style="min-width:0"><p style="margin:0;font-weight:700">${esc(r.title)}</p>${r.detail ? `<p class="small" style="margin:2px 0 0">${esc(r.detail)}</p>` : ''}</div></div>`).join('')}</div>`;
}

export function readyMarkup(conds) {
  const met = conds.filter(c => c.state === 'ok').length;
  return `<div class="card hl"><p class="ch">readiness <span class="r">checked by @examiner</span></p>
   <p style="margin:0;font-size:44px;font-weight:800;letter-spacing:-.02em;line-height:1">${met} <span style="font-size:20px;color:var(--muted);font-weight:600">of ${conds.length} conditions met</span></p>
   <div style="display:grid;grid-template-columns:repeat(${conds.length},minmax(0,1fr));gap:4px;margin:16px 0 8px" aria-hidden="true">${conds.map(c => `<span style="height:8px;border-radius:2px;background:${c.state === 'ok' ? 'var(--accent)' : 'var(--line)'}"></span>`).join('')}</div>
   ${conds.map(c => `<div class="li"><div class="t"><b style="font-size:15px">${esc(c.title)}</b><span>${esc(c.text)}</span></div>${stat(c.state, { ok: 'met', warn: 'needs work', bad: 'not met', none: 'not yet' }[c.state])}</div>`).join('')}
   <p class="note">These conditions are a draft. The teacher sets the final conditions.</p></div>`;
}

function examMarkup() {
  const v = k => esc(setting(`exam_${k}`, '') || `[${k === 'date' ? 'date and time' : k === 'length' ? 'duration' : k === 'where' ? 'in class or online' : '%'}]`);
  return `<div class="card"><p class="ch">the exam <span class="r">draft format</span></p><dl class="kv" style="margin:0"><dt>date</dt><dd>${v('date')}</dd><dt>length</dt><dd>${v('length')}</dd><dt>part A</dt><dd>Closed questions on all modules, marked by @examiner and reviewed by the teacher. Weight: ${v('weightA')}.</dd><dt>part B</dt><dd>You direct an agent on a small task and submit the session record. The teacher grades it. Weight: ${v('weightB')}.</dd><dt>where</dt><dd>${v('where')}</dd></dl></div>`;
}

function tilesMarkup(t, exam = true) {
  const w = t.w || words();
  return tiles([
    ['quiz questions answered', t.answered, t.answeredSub],
    [`quiz score after ${w.many}`, t.score, t.scoreSub],
    ['practice accuracy', t.practice, t.practiceSub],
    ['modules studied', t.modules, t.modulesSub],
    ['projects passing', t.projects, t.projectsSub],
    ...(exam ? [['exam readiness', t.ready, 'conditions met']] : []),
  ]);
}

// Your score after each lesson against the group, and your score before it,
// which shows what the lesson added (decision of 9 December 2026).
function scoreChart(scores, before, groupAvg, labels, w = words()) {
  return chart({ type: 'line', labels, min: 0, max: 100, ticks: [0, 25, 50, 75, 100], fmt: 'pct', aria: `Your quiz score before and after each ${w.one}, compared with the group average after it.`, series: [{ name: 'You after', values: scores, color: '#3DDC97' }, { name: 'You before', values: before, color: '#E3B341' }, { name: 'Group after', values: groupAvg, color: '#8B949E', dash: true }] });
}
const scoreLegend = '<div class="legend"><span><i></i>You after</span><span><i style="background:#E3B341"></i>You before</span><span><i class="ref"></i>Group after</span></div>';

// ---------- shared data for a signed-in student ----------
function studentData(ctx) {
  const u = ctx.user, g = ctx.group, prog = programme(g.programme);
  const matrix = M.groupMatrix(g.id);
  const live = M.personLive(matrix, u.id);
  const avgs = M.groupLessonAverages(matrix);
  const prac = M.practiceOf(u.id, g.programme);
  const projs = M.projectsOf(u.id);
  const ready = M.readiness(u, { live, prac, projects: projs });
  return { u, g, prog, matrix, live, avgs, prac, projs, ready };
}

function groupInfo(ctx) {
  const g = ctx.group;
  // A student sees their own address; the student view has none (owner, 16 December 2026).
  return { inst: g.institution, instS: M.instShort(g.institution), group: g.code, who: ctx.user.email };
}

// ---------- My program ----------
function programmeBody(prog, info, lessons, interactive, ctx) {
  const w = W(ctx);
  const byModule = new Map();
  // A lesson whose date has passed counts as taught, even if the teacher did
  // not run it on the site (decision of 1 November 2026).
  const phase = l => lessonPhase(l);
  for (const l of lessons) for (const n of lessonModules(l)) if (!byModule.has(n) || phase(l) !== 'held') byModule.set(n, l);
  const next = lessons.find(l => phase(l) === 'live') || lessons.find(l => phase(l) !== 'held');
  const parts = prog.parts.map(p => {
    let rows = '';
    for (let n = p.from; n <= p.to; n++) {
      const m = prog.modules.find(x => x.n === n);
      const l = byModule.get(n);
      const st = !l ? '' : phase(l) === 'held' ? stat('ok', 'taught') : phase(l) === 'live' ? '<span class="chip solid">live now</span>' : `<span class="chip">${w.one} ${l.number} · ${esc(l.starts_at ? dayLabel(l.starts_at) : fmtDate(l.starts_at))}</span>`;
      const has = moduleContent(prog.id, n);
      const title = interactive && has ? `<a href="/study/${n}" style="color:var(--fg);text-decoration:none">${esc(m.title)}</a>` : esc(m.title);
      rows += `<div class="li"><span class="n">${pad(n)}</span><div class="t"><b>${title}</b><span>${esc(m.summary)}</span></div>${st}</div>`;
    }
    return `<div class="section"><div class="row" style="gap:6px 14px;margin-bottom:6px"><span class="mono" style="color:var(--accent);font-size:14px">part-${p.n}/</span><h3 class="h3" style="margin:0;font-size:21px">${esc(p.title)}</h3><span class="mono small">modules ${pad(p.from)}–${pad(p.to)}</span></div><p class="fg2" style="margin:0 0 12px;font-size:15px">${esc(p.text)}</p><div class="card" style="padding:4px 20px">${rows}</div></div>`;
  }).join('');
  const nextCard = next
    ? `<div class="card hl" style="--b:420px;flex:999 1 420px"><p class="ch">${phase(next) === 'live' ? `${w.one} running now` : phase(next) === 'today' ? `today\'s ${w.one}` : `next ${w.one}`} <span class="r">${esc(fmtDate(next.starts_at))}</span></p><h2 class="h2" style="font-size:24px">${w.One} ${next.number} · ${esc(lessonTitle(prog.id, next))}</h2><p class="fg2" style="margin:0 0 16px">${next.room ? `On campus, in room ${esc(next.room)}. ` : ''}${(prog.quiz || {}).before === false ? 'The quiz on this session opens when it ends. Take it on Test your understanding before your next session.' : (prog.quiz || {}).before === 'previous-session' ? 'The quiz before this session is open until it starts, and the quiz after it opens when it ends. Take both on Test your understanding.' : `The quiz before this ${w.one} opens 3 days before it, and the quiz after it when it ends. Take both on Test your understanding.`}</p><div class="row"><a class="btn pri" href="/class">Test your understanding</a>${next.zoom_url ? `<a class="btn sec" href="${esc(next.zoom_url)}" rel="noopener">Zoom link</a>` : ''}</div></div>`
    : `<div class="card" style="--b:420px;flex:999 1 420px"><p class="ch">next ${w.one}</p><p class="fg2" style="margin:0">Your teacher has not set the next ${w.one} yet.</p></div>`;
  // A weight set by the teacher wins; otherwise the weight from the syllabus.
  const weight = k => esc(setting(`weight_${k}`, '') || (prog.grade.find(x => x.key === k) || {}).weight || '[%]');
  const ticks = arr => `<div class="ticks" style="margin:0">${arr.map(t => `<p>${I.check}<span>${esc(t)}</span></p>`).join('')}</div>`;
  const extra = [
    prog.outcomes ? `<div class="section card"><p class="ch">what you will be able to do</p>${ticks(prog.outcomes)}${prog.prerequisites ? `<p class="note">${esc(prog.prerequisites)}</p>` : ''}</div>` : '',
  ].join('');
  const after = [
    prog.gradeNotes ? `<div class="section card"><p class="ch">how your work is graded</p>${prog.gradeNotes.map(t => `<p class="fg2" style="margin:0 0 10px;font-size:15px">${esc(t)}</p>`).join('')}</div>` : '',
    prog.projects && prog.projects.some(x => x.text) ? `<h2 class="h2 section">Projects</h2><div class="cols" style="--b:320px;align-items:stretch">${prog.projects.map(x => `<div class="card"><p class="ch">${esc(x.title.toLowerCase())}</p><p class="fg2" style="margin:0;font-size:15px">${esc(x.text || '')}</p></div>`).join('')}</div><div class="section card"><p class="ch">project rules</p>${ticks(prog.projectRules)}</div>` : '',
    prog.policies ? `<h2 class="h2 section">Course policies</h2><div class="cols" style="--b:300px;align-items:stretch">${prog.policies.map(x => `<div class="card"><p class="ch">${esc(x.title.toLowerCase())}</p><p class="fg2" style="margin:0;font-size:15px">${esc(x.text)}</p></div>`).join('')}</div>` : '',
    // Students get the course on the site, never as a book (owner, 10 December 2026).
    prog.reading ? `<div class="section card"><p class="ch">reading</p><ul class="fg2" style="margin:0 0 10px;padding-left:20px;font-size:14.5px">${prog.reading.list.map(r => `<li style="margin-bottom:6px">${esc(r)}</li>`).join('')}</ul><p class="small" style="margin:0">${esc(prog.reading.note || '')}</p></div>` : '',
  ].join('');
  return `<div class="cols" style="align-items:stretch">${nextCard}
   <div class="card" style="flex:1 1 300px"><p class="ch">your group</p><dl class="kv" style="margin:0">${info.inst ? `<dt>institution</dt><dd>${esc(info.inst)}</dd><dt>group</dt><dd>${esc(info.group)}</dd>` : ''}<dt>teacher</dt><dd>Mikael Gorsky</dd>${info.who ? `<dt>signed in as</dt><dd class="mono" style="font-size:13.5px">${esc(info.who)}</dd>` : ''}</dl><p class="note">The site placed you in this group from the list your teacher keeps.</p></div></div>
   <div class="section"><h2 class="h2">About the program</h2>${prog.description.map(p => `<p class="lede" style="margin-bottom:12px">${esc(p)}</p>`).join('')}</div>${extra}
   <div class="cols section" style="--b:260px;gap:14px">${prog.grade.map(a => `<div class="card" style="padding:16px 18px"><p class="ch" style="margin-bottom:6px">${esc(a.title)} <span class="r">${weight(a.key)} of the grade</span></p><p style="margin:0;font-size:15px" class="fg2">${esc(a.text)}</p></div>`).join('')}</div>
   ${interactive ? scheduleCard(prog, lessons, phase) : ''}
   <h2 class="h2 section">Curriculum</h2>${parts}${after}
   ${interactive && ctx ? filesCard(ctx) : ''}
   <div class="cols section"><div class="card" style="--b:320px"><p class="ch">teacher</p><p style="margin:0 0 6px;font-weight:800;font-size:18px">Mikael Gorsky</p><p class="fg2" style="margin:0 0 14px;font-size:15px">Questions about the program go to your teacher through the Contact us page. Questions about the rules can also go to ${agS('tutor')}.</p><a class="btn sec" href="/contact">Contact us</a></div></div>`;
}

// The files the teacher shares with the group (decision of 9 December 2026).
function filesCard(ctx) {
  const fs_ = F.filesOfGroup(ctx.group.id);
  const rows = fs_.map(f => `<div class="li" style="align-items:center;gap:10px 18px"><div class="t" style="flex:1 1 260px;min-width:0"><b style="font-size:15.5px">${esc(f.name)}</b>${f.description ? `<span>${esc(f.description)}</span>` : ''}</div><span class="mono small">${f.kind === 'link' ? 'link' : esc(F.sizeText(f.size))}</span><a class="btn sec" style="min-height:38px;font-size:14px" href="/files/${f.id}"${f.kind === 'link' ? ' rel="noopener" target="_blank"' : ''}>Download</a></div>`).join('');
  return `<div class="section card" id="files"><p class="ch">course files <span class="r">from your teacher</span></p>${rows || '<p class="fg2" style="margin:0">Your teacher has not shared any files with your group yet.</p>'}</div>`;
}

// The meetings of the student's own group, from the semester schedule.
const PHASE_CHIP = { held: () => stat('ok', 'held'), live: () => '<span class="chip solid">live now</span>', today: () => '<span class="chip solid">today</span>', coming: () => '<span class="chip">coming</span>' };
function scheduleCard(prog, lessons, phase) {
  const w = words(prog.id);
  if (!lessons.length) return '<div class="section card"><p class="ch">your schedule</p><p class="fg2" style="margin:0">Your teacher has not put the schedule of your group on the site yet.</p></div>';
  const rows = lessons.map(l => {
    const ms = lessonModules(l);
    return `<tr><td class="m">${l.number}</td><td class="m">${l.starts_at ? esc(dayLabel(l.starts_at)) : '[date]'}</td><td class="m">${l.starts_at ? `${esc(timeLabel(l.starts_at))}${l.ends_at ? `–${esc(timeLabel(l.ends_at))}` : ''}` : ''}</td><td class="m">${esc(l.room || '')}</td><td>${ms.length ? `<span class="mono small" style="display:block">module${ms.length > 1 ? 's' : ''} ${ms.join(' and ')}</span>` : ''}${esc(lessonTitle(prog.id, l))}</td><td>${PHASE_CHIP[phase(l)]()}</td></tr>`;
  }).join('');
  return `<div class="section"><h2 class="h2">Your schedule</h2><p class="fg2" style="margin:0 0 12px;font-size:15px">The meetings of your group, in ${zoneName()}. The Teaching Assistant knows this schedule and today's date, so you can ask it what today's class covers and what to read for it.</p><div class="card" style="padding:6px 0"><div class="scroll"><table class="tbl" style="min-width:680px"><thead><tr><th>${w.one}</th><th>date</th><th>time</th><th>room</th><th>content</th><th></th></tr></thead><tbody>${rows}</tbody></table></div></div></div>`;
}

export function programmePage(ctx) {
  const w = W(ctx);
  const prog = programme('ase');
  if (!signedIn(ctx)) {
    const sampleLessons = Array.from({ length: 8 }, (_, i) => ({ number: i + 1, module: i + 1, state: 'ended' })).concat([{ number: 9, module: 9, state: 'planned', starts_at: null }]);
    // The example names no institution or group: a visitor of one group must
    // not learn that others exist (decision of 10 December 2026). It also stops
    // before the course content, so no visitor reads another course's grade as
    // theirs (owner, 21 December 2026).
    const ex = `<div class="card" style="margin-bottom:16px"><h2 class="h1" style="font-size:32px;margin:0">${esc(prog.title)}</h2></div>` + programmeBody(prog, { who: 'student@gmail.com' }, sampleLessons, false).split('<h2 class="h2 section">Curriculum</h2>')[0].split('<div class="section"><h2 class="h2">About the program</h2>')[0];
    return `<div class="wrap page">${head('cat program', 'My program', `This page gives you the overview of the program you are enrolled in: its curriculum, your ${w.one} calendar, the parts of your grade and the rules.`)}
     ${steps([['Register once', 'Register with the email address you gave your course organizer.'], ['The site finds your group', 'The site reads your institution and group from the list your teacher keeps.'], ['Your program opens', `This page shows your program, and the other sections show your ${w.many}, modules and projects.`]])}
     <div class="section">${exFrame('the overview of a program', ex)}</div>
     <p class="fg2" style="font-size:15px">After you sign in, this page shows your own program: its curriculum, schedule, grade and rules.</p>
     ${signStrip('Sign in to see your program.', ['the curriculum, part by part and module by module', `your ${w.one} calendar and the Zoom link`, `the parts of your grade and the rules for projects${hasExam('ase') ? ' and the exam' : ''}`, 'the files your teacher shares'])}</div>`;
  }
  const g = ctx.group, p = programme(g.programme);
  return `<div class="wrap page">${head('cat program', esc(p.title), `${esc(g.institution)} · group ${esc(g.code)} · teacher Mikael Gorsky`, `<span class="chip">${p.modules.length} modules · ${p.parts.length} parts</span>`)}
   ${programmeBody(p, groupInfo(ctx), M.lessonsOf(g.id), true, ctx)}</div>`;
}

// ---------- Test your understanding ----------
// Renamed from Learn in class on 9 December 2026: the page is named by what it
// gives the student. Since the same day each lesson has a quiz before it and a
// quiz after it, taken at home, instead of exercises during the lesson, which
// distracted students from the lecture.
// Each quiz names the session it is about, so that the quiz before the next
// session is not taken for a quiz on the one just held (owner, 17 December 2026).
const quizIntro = (kind, w, l) => {
  if (!l || !l.number || !l.starts_at) return kind === 'before' ? `What do you already know about the topic of this ${w.one}? Answer from what you know now; there is nothing to prepare.` : `What did you learn and remember from this ${w.one}? These questions are specific to what was taught.`;
  if (kind === 'before') return `This quiz is about ${w.one} ${l.number}, which has not been held yet. Answer from what you know now: it has not been taught, and there is nothing to prepare.`;
  const tz = zoneOfProgramme((get('SELECT programme FROM groups WHERE id = ?', l.group_id) || {}).programme);
  const day = new Date(l.starts_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: tz });
  return `This quiz is about ${w.one} ${l.number}, held on ${day}. What did you learn and remember from it? These questions are specific to what was taught.`;
};
const quizHead = (kind, number, w = words()) => `quiz ${kind} ${w.one} ${number}`;

// The form of an open quiz. With "example" set, it is a picture that cannot be sent.
export function quizMarkup(d) {
  const qs = d.items.map((it, i) => {
    const opts = JSON.parse(it.options).map(([k, t]) => {
      const on = d.mine[it.id] === k;
      const input = d.example ? '' : `<input type="radio" name="q${it.id}" value="${esc(k)}"${on ? ' checked' : ''}>`;
      return `<label class="opt"${d.example ? ` aria-pressed="${on}"` : ''}>${input}<span class="k">[${esc(k.toUpperCase())}]</span><span>${esc(t)}</span></label>`;
    }).join('');
    return `<fieldset class="qz"><legend><span class="mono small" style="display:block;margin:0 0 6px">question ${i + 1} of ${d.items.length} · ${esc(it.label.toLowerCase())}</span><b>${esc(it.question)}</b></legend>${opts}</fieldset>`;
  }).join('');
  const answered = d.items.filter(it => d.mine[it.id]).length;
  // The written task of the test after a session (decision of 10 December 2026).
  const w = d.written;
  const written = w ? `<div class="qz" style="border:0;padding:0;margin:18px 0 8px"><p class="mono small" style="margin:0 0 6px">written task</p><p style="margin:0 0 8px"><b>${esc(w.task)}</b></p><p class="fg2" style="margin:0 0 10px;font-size:15px">Pass condition: ${esc(w.pass)}</p>
   <label class="f" for="w${d.lesson.id}">Your answer</label><textarea class="inp" id="w${d.lesson.id}" name="written" rows="6" maxlength="${Q.WRITTEN_MAX}">${esc((w.mine && w.mine.text) || '')}</textarea>
   <p class="note" style="margin-top:6px">Your teacher marks this task as passed or not passed against the pass condition.</p></div>` : '';
  const body = `<p class="ch">${quizHead(d.kind, d.lesson.number, d.words)} · ${d.items.length} questions <span class="r">closes ${esc(d.closesText)}</span></p>
   <h2 class="h2" style="font-size:24px">${esc(d.title)}</h2><p class="fg2" style="margin:0 0 18px">${quizIntro(d.kind, d.words || words(), d.example ? null : d.lesson)}</p>${qs}${written}
   <div class="row" style="justify-content:space-between;margin-top:6px"><span class="mono small">${answered} of ${d.items.length} answered</span><button type="${d.example ? 'button' : 'submit'}" class="btn pri"${d.example ? ' disabled' : ''}>Save my answers</button></div>
   <p class="note">You can change your answers until the quiz closes. Then you see the right answers and your score. ${esc(d.counts || 'Taking the quizzes counts towards class engagement.')}</p>`;
  return d.example ? `<div class="card hl">${body}</div>`
    : `<form method="post" action="/class/quiz" class="card hl"><input type="hidden" name="lesson" value="${d.lesson.id}"><input type="hidden" name="kind" value="${d.kind}">${body}</form>`;
}

// A closed quiz: the student's answers against the right ones.
function quizReview(d) {
  const rows = d.items.map((it, i) => {
    const opts = Object.fromEntries(JSON.parse(it.options));
    const mine = d.mine[it.id];
    // A question without a right answer is not counted: the teacher removed
    // it from the score (owner, 17 December 2026: session 3 asked about the
    // Tribunal, which it had not taught).
    if (!it.correct) return `<div class="li" style="align-items:flex-start"><span class="fg2" style="flex:0 0 auto;margin-top:2px">–</span><div class="t"><b style="font-size:15px">${i + 1}. ${esc(it.question)}</b><span>${mine ? `Your answer: [${esc(mine.toUpperCase())}] ${esc(opts[mine] || '')}. ` : ''}This question is not counted in your score.</span></div></div>`;
    const ok = mine && mine === it.correct;
    return `<div class="li" style="align-items:flex-start"><span style="color:${ok ? 'var(--accent)' : 'var(--bad)'};flex:0 0 auto;margin-top:2px">${ok ? I.check : I.x}</span><div class="t"><b style="font-size:15px">${i + 1}. ${esc(it.question)}</b><span>${mine ? `Your answer: [${esc(mine.toUpperCase())}] ${esc(opts[mine] || '')}. ` : 'You did not answer. '}${ok ? '' : `The right answer: [${esc(it.correct.toUpperCase())}] ${esc(opts[it.correct] || '')}.`}</span></div></div>`;
  }).join('');
  const right = d.items.filter(it => it.correct && d.mine[it.id] === it.correct).length;
  const counted = d.items.filter(it => it.correct).length;
  const w = d.written;
  const wState = w ? (!w.mine ? 'You did not answer.' : w.mine.mark === 'pass' ? 'Passed' : w.mine.mark === 'fail' ? 'Not passed' : "Waiting for your teacher's mark") : '';
  const wRow = w ? `<div class="li" style="align-items:flex-start"><div class="t"><b style="font-size:15px">Written task · ${esc(wState)}</b><span>${esc(w.task)}</span>${w.mine ? `<span style="white-space:pre-wrap">Your answer: ${esc(w.mine.text)}</span>` : ''}</div></div>` : '';
  return `<details class="card"><summary style="cursor:pointer;list-style:none"><p class="ch" style="margin:0">${quizHead(d.kind, d.lesson.number, d.words)} <span class="r">${right} of ${counted} right${w ? ` · written task: ${esc(wState.replace(/\.$/, '').toLowerCase())}` : ''} · open to review</span></p></summary><div style="margin-top:12px">${rows}${wRow}</div></details>`;
}

export function classPage(ctx) {
  const w = W(ctx);
  if (!signedIn(ctx)) {
    const exItems = [
      { id: 1, label: 'Module 11', question: 'What decides most of how well a coding agent works on your project?', options: JSON.stringify([['a', 'The size of the model.'], ['b', 'The context you give it.'], ['c', 'The speed of your computer.'], ['d', 'The programming language.']]) },
      { id: 2, label: 'Module 11', question: 'What is a context file, such as CLAUDE.md, for?', options: JSON.stringify([['a', 'It stores the passwords of the project.'], ['b', 'It lists the bugs found so far.'], ['c', 'It briefs the agent on the project at the start of each session.'], ['d', 'It replaces the README.']]) },
    ];
    const sample = quizMarkup({ words: w, example: true, kind: 'before', lesson: { number: 7 }, title: `${w.One} 7 · ${moduleTitle('ase', 11)}`, items: exItems, mine: { 1: 'b' }, closesText: 'Tue, 10:00' });
    return `<div class="wrap page">${head('test --understanding', 'Test your understanding', `Each ${w.one} has 2 short quizzes that you take on your own time, not during the lecture. The quiz before the ${w.one} asks 3 general questions on what you already know. The quiz after the ${w.one} asks 10 specific questions on what you learned and remembered. Comparing the two shows you, and your teacher, what the ${w.one} gave you.`, ag('proctor'))}
     ${steps([[`Before the ${w.one}`, `The quiz opens 3 days before the ${w.one} and closes when it starts. It asks 3 general questions on the topic.`], [`During the ${w.one}`, 'You listen and take part. Nothing on the site needs your attention.'], [`After the ${w.one}`, `The quiz opens when the ${w.one} ends and stays open for 3 days. It asks 10 specific questions on what was taught.`], ['See what you learned', 'When a quiz closes, you see the right answers and your score, before and after, against the average of your group.']])}
     <div class="cols section" style="align-items:flex-start"><div style="--b:420px;flex:999 1 420px">${exFrame(`a quiz before a ${w.one}`, sample)}</div><div style="--b:340px">${exFrame(`the ${w.one} rating`, pulseMarkup({ w, lessonNo: 8, moduleTitle: moduleTitle('ase', 8), sample: { r: 4, helped: ['Quizzes'], blocked: ['Too fast'] }, idPrefix: 'ex' }))}</div></div>
     ${signStrip(`Sign in to take the quizzes of your ${w.many} and see your scores.`, [`the quizzes of your ${w.many} as soon as they open`, 'the right answers when a quiz closes', `your score before and after each ${w.one}, set against your group`, `the rating form for each ${w.one}`])}</div>`;
  }
  const d = studentData(ctx);
  const open = Q.openQuizzesFor(ctx.user.id, d.g.id);
  const fmtMs = ms => `${dayLabel(new Date(ms).toISOString())}, ${timeLabel(new Date(ms).toISOString())}`;
  const qr = d.prog.quiz || {};
  const writtenOf = (l, kind) => { const t = kind === 'after' && Q.writtenTaskFor(l); return t ? { ...t, mine: Q.myWritten(ctx.user.id, l.id) } : null; };
  const forms = open.map(o => quizMarkup({ words: w, written: writtenOf(o.lesson, o.kind), counts: qr.counts, kind: o.kind, lesson: o.lesson, title: `${w.One} ${o.lesson.number} · ${lessonTitle(d.g.programme, o.lesson)}`, items: o.items, mine: Q.myQuizAnswers(ctx.user.id, o.lesson.id, o.kind), closesText: fmtMs(o.closes) })).join('');
  const nq = Q.nextQuiz(d.g.id);
  const none = `<div class="card"><p class="ch">no quiz is open now</p><p class="fg2" style="margin:0">${nq ? `The ${quizHead(nq.kind, nq.lesson.number, w)} opens on ${esc(fmtMs(nq.opens))}.` : 'No quiz is planned yet.'}</p></div>`;
  // The closed quizzes of the last 2 lessons that had any, newest first.
  const closed = [];
  for (const l of [...d.matrix.lessons].reverse()) {
    // A test reopened for this student shows no right answers until it closes for them.
    for (const kind of ['after', 'before']) if (l.kinds[kind].n && !Q.extendedUntil(ctx.user.id, l.id, kind)) closed.push({ lesson: l, kind, words: w, written: writtenOf(l, kind), items: Q.quizItems(l.id, kind), mine: Q.myQuizAnswers(ctx.user.id, l.id, kind) });
    if (closed.length >= 3) break;
  }
  const next = M.liveLesson(d.g.id) || M.nextLesson(d.g.id);
  const plan = next ? `<div class="card"><p class="ch">next ${w.one} <span class="r">${esc(fmtDate(next.starts_at))}</span></p><p style="margin:0 0 10px;font-weight:700">${w.One} ${next.number} · ${esc(lessonTitle(d.g.programme, next))}</p>${next.room ? `<p class="fg2" style="margin:0 0 10px">Room ${esc(next.room)}</p>` : ''}${next.zoom_url ? `<a class="btn sec wide" href="${esc(next.zoom_url)}" rel="noopener">Zoom link</a>` : ''}</div>` : '';
  const studyMod = next ? next.module : null;
  const rate = M.lessonToRate(ctx.user);
  const survey = M.openSurvey(d.g.id);
  const surveyCard = survey && !M.mySurveyAnswer(ctx.user, survey.id) ? `<div class="section">${surveyMarkup(survey)}</div>` : '';
  const pctOr = v => (v == null ? '–' : `${v}%`);
  const rows = d.matrix.lessons.map((l, i) => {
    const mine = l.state === 'ended' ? M.myLessonRating(ctx.user.id, l.id) : null;
    const c = d.live.cells[i];
    return `<tr><td class="m">${l.number}</td><td>${esc(lessonTitle(d.g.programme, l))}</td><td>${squares(c.answered, l.opened)}</td><td class="m">${l.kinds.before.n ? pctOr(d.live.beforeScores[i]) : '–'}</td><td class="m">${l.kinds.after.n ? pctOr(d.live.scores[i]) : '–'}</td><td class="m">${pctOr(d.avgs[i].score)}</td><td class="m">${mine ? mine.rating + ' / 5' : l.state === 'ended' ? 'not rated' : '–'}</td></tr>`;
  }).join('');
  return `<div class="wrap page">${head('test --understanding', 'Test your understanding', open.length ? 'A quiz is open now. Take it on your own time, before it closes.' : qr.before === false ? 'Each session has a quiz after it, on what you learned. It opens when the session ends and closes before your next session.' : `Each ${w.one} has a quiz before it, on what you already know, and a quiz after it, on what you learned. They open and close by the calendar.`, ag('proctor'))}
   <div class="cols" style="align-items:flex-start"><div class="stack" style="--b:520px;flex:999 1 520px">${forms || none}${closed.map(quizReview).join('')}</div>
   <div class="stack" style="flex:1 1 300px">${plan}${studyMod && moduleContent(d.g.programme, studyMod) ? `<div class="card flat"><p class="ch">study this module</p><p style="margin:0 0 12px;font-weight:700">${esc(moduleTitle(d.g.programme, studyMod))}</p><a class="btn out" href="/study/${studyMod}">open the study page</a></div>` : ''}</div></div>
   ${surveyCard}
   ${rate ? `<div class="section">${pulseMarkup({ w, lessonId: rate.lesson.id, lessonNo: rate.lesson.number, moduleTitle: lessonTitle(d.g.programme, rate.lesson), mine: rate.mine })}</div>` : ''}
   ${d.matrix.lessons.length ? `<div class="section"><div class="sechead"><h2 class="h2">Your ${w.many}</h2><p class="small">Scores appear when a quiz closes.</p></div><div class="card" style="padding:6px 0"><div class="scroll"><table class="tbl"><thead><tr><th>${w.one}</th><th>module</th><th>answered</th><th>before</th><th>after</th><th>group after</th><th>your rating</th></tr></thead><tbody>${rows}</tbody></table></div></div></div>` : ''}
   </div>`;
}

// ---------- Study alone ----------
export function studyPage(ctx) {
  const w = W(ctx);
  if (!signedIn(ctx)) {
    const studyEx = `<div class="card"><p class="mono small" style="margin:0 0 6px">module 01</p><h2 class="h2" style="font-size:23px">${esc(moduleTitle('ase', 1))}</h2><div class="cols" style="--b:220px;gap:12px;margin:14px 0">
      <div class="card flat" style="padding:14px"><p class="ch" style="margin-bottom:4px">idea-1</p><p style="margin:0;font-weight:800">A discipline, not a tool</p></div><div class="card flat" style="padding:14px"><p class="ch" style="margin-bottom:4px">idea-4</p><p style="margin:0;font-weight:800">The central tension</p></div></div>
      <p class="mono small" style="margin:0 0 8px">practice · exercise 1 of 3</p><p style="margin:0 0 10px;font-weight:700">Which tension does this course set out to answer?</p>
      <button type="button" class="opt" aria-pressed="true"><span class="k">[A]</span><span>The speed of production has outrun our ability to trust the result.</span></button><button type="button" class="opt" aria-pressed="false"><span class="k">[B]</span><span>Models are still too expensive for everyday coding.</span></button>
      <p class="status" style="margin-top:6px"><span style="color:var(--accent)">${I.check}</span>Correct. Module 1 names this tension.</p></div>`;
    return `<div class="wrap page">${head('study --alone', 'Study alone', `Each module of your program has a study page with key ideas, slides, the recording of the ${w.one} and practice exercises. ${agS('tutor')} answers your questions about the course rules, the ${w.many} and the site.`, ag('tutor'))}
     ${steps([['Read the key ideas', 'Each study page opens with the 4 or 5 ideas of the module.'], ['Watch or review', `The slides and the recording of the ${w.one} are on the same page.`], ['Practice', 'Practice exercises show at once whether you were right. They count towards no grade.'], ['Ask', `@tutor answers questions about the rules, the ${w.many} and the site, up to 20 a day.`]])}
     <div class="cols section" style="align-items:flex-start"><div style="--b:420px;flex:999 1 420px">${exFrame('a study page', studyEx)}</div><div style="--b:340px">${exFrame('a question to the tutor', tutorMarkup({ w, sample: true, left: 18, id: 'askEx' }))}</div></div>
     ${signStrip('Sign in to study the modules of your program.', ['the study page of each module taught so far', 'practice exercises, with your own results kept', 'questions to @tutor', `suggestions on what to review before the next ${w.one}`])}</div>`;
  }
  const d = studentData(ctx);
  const used = ctx.db.get('SELECT count FROM tutor_usage WHERE user_id = ? AND day = ?', ctx.user.id, new Date().toISOString().slice(0, 10));
  const left = 20 - (used ? used.count : 0);
  const withContent = Object.keys(d.prac).map(Number);
  const studied = withContent.filter(n => d.prac[n].studied);
  const next = M.liveLesson(d.g.id) || M.nextLesson(d.g.id);
  const contMod = withContent.find(n => !d.prac[n].studied) || (next ? next.module : null);
  const weak = withContent.filter(n => d.prac[n].accuracy != null && d.prac[n].accuracy < 70).sort((a, b) => d.prac[a].accuracy - d.prac[b].accuracy)[0];
  const list = d.prog.modules.map(m => {
    const p = d.prac[m.n];
    const st = !p ? '<span class="chip none">study page not ready</span>' : p.studied ? stat('ok', `practice ${p.accuracy == null ? 'done' : p.accuracy + '%'}`) : p.done ? '<span class="chip solid">in progress</span>' : '<span class="chip">not started</span>';
    return `<div class="li"><span class="n">${pad(m.n)}</span><div class="t"><b>${p ? `<a href="/study/${m.n}" style="color:var(--fg);text-decoration:none">${esc(m.title)}</a>` : esc(m.title)}</b><span>${esc(m.summary)}</span></div>${st}</div>`;
  }).join('');
  const cont = contMod && d.prac[contMod]
    ? `<div class="card hl"><p class="ch">continue <span class="r">module ${pad(contMod)}</span></p><h2 class="h2" style="font-size:24px">${esc(moduleTitle(d.g.programme, contMod))}</h2><p class="small" style="margin:0 0 16px">Practice: ${d.prac[contMod].done} of ${d.prac[contMod].total} exercises done.</p><a class="btn pri" href="/study/${contMod}">Continue studying</a></div>`
    : '<div class="card"><p class="ch">continue</p><p class="fg2" style="margin:0">You have studied every module that has a study page so far. New pages appear as the course goes on.</p></div>';
  const sugg = weak ? `<div class="card flat"><p class="ch">suggestion from @tutor</p><p class="fg2" style="margin:0">Your practice score on module ${weak} was ${d.prac[weak].accuracy}%. Read its key ideas again, then try its exercises again.</p></div>` : '';
  // Questions the tutor passed on carry no asker, so the teacher's answers are
  // published to every student of the program.
  const answered = ctx.db.all('SELECT question, answer FROM tutor_passed WHERE programme = ? AND answer IS NOT NULL ORDER BY at DESC LIMIT 6', d.g.programme);
  const fromTeacher = answered.length ? `<div class="card flat"><p class="ch">answers from your teacher</p>${answered.map(a => `<div style="padding:8px 0;border-bottom:1px solid var(--line2)"><p style="margin:0 0 4px;font-weight:700;font-size:15px">${esc(a.question)}</p><p class="fg2" style="margin:0;font-size:15px">${esc(a.answer)}</p></div>`).join('')}</div>` : '';
  return `<div class="wrap page">${head('study --alone', 'Study alone', `Work through each module at your own pace. ${agS('tutor')} answers questions about the course rules, the ${w.many} and the site.`)}
   <div class="cols" style="align-items:flex-start"><div class="stack" style="--b:420px;flex:999 1 420px">${cont}${sugg}${fromTeacher}</div><div style="flex:1 1 340px">${tutorMarkup({ w, left, id: 'ask' })}</div></div>
   <div class="section"><div class="sechead"><h2 class="h2">Modules</h2><p class="small mono">${studied.length} studied · ${withContent.length} with study pages · ${d.prog.modules.length} in all</p></div><div class="card" style="padding:4px 20px">${list}</div></div></div>`;
}

export function modulePage(ctx, n) {
  const w = W(ctx);
  const g = ctx.group, progId = g.programme;
  const mc = moduleContent(progId, n);
  const title = moduleTitle(progId, n);
  if (!mc) return `<div class="wrap page"><p class="eyebrow"><a href="/study" style="color:var(--muted)">study</a> / module ${pad(n)}</p><h1 class="h1">${esc(title)}</h1><div class="card dash" style="max-width:680px"><p class="fg2" style="margin:0">The study page for this module is not ready yet. It appears here before the ${w.one} on this module.</p></div></div>`;
  const prac = M.practiceOf(ctx.user.id, progId)[n];
  // The teacher's answer to an exercise that a test's written task comes from
  // stays hidden until that test closes (owner, 16 December 2026).
  const held = new Map(all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL', g.id)
    .map(l => [l, Q.writtenTaskFor(l)]).filter(([l, t]) => t && t.module === n && (Q.quizState(l, 'after') !== 'closed' || Q.extendedUntil(ctx.user.id, l.id, 'after')))
    .map(([l, t]) => [t.exercise, l.number]));
  const exHtml = mc.practice.map((e, i) => {
    const mine = prac.answers[e.id];
    if (e.kind === 'choice') {
      const checked = Boolean(mine);
      const opts = e.options.map(([k, t]) => {
        const on = mine && mine.answer === k;
        const cls = checked && on ? (k === e.correct ? ' right' : ' wrong') : '';
        return `<button type="submit" name="answer" value="${esc(k)}" class="opt${cls}" aria-pressed="${on}"><span class="k">[${esc(k.toUpperCase())}]</span><span>${esc(t)}</span></button>`;
      }).join('');
      const res = !checked ? '' : mine.correct ? `<p class="status" role="status" style="margin:6px 0 0"><span style="color:var(--accent)">${I.check}</span>${esc(e.right)}</p>` : `<p class="status" role="status" style="margin:6px 0 0"><span style="color:var(--bad)">${I.x}</span>${esc(e.wrong)}</p>`;
      return `<form method="post" action="/study/${n}/practice#${e.id}" class="card" id="${e.id}"><input type="hidden" name="exercise" value="${esc(e.id)}"><p class="mono small" style="margin:0 0 8px">exercise ${i + 1} of ${mc.practice.length} · choose one</p><h3 class="h3" style="font-size:19px;margin-bottom:14px">${esc(e.question)}</h3>${opts}${res}</form>`;
    }
    return `<form method="post" action="/study/${n}/practice#${e.id}" class="card" id="${e.id}"><input type="hidden" name="exercise" value="${esc(e.id)}"><p class="mono small" style="margin:0 0 8px">exercise ${i + 1} of ${mc.practice.length} · short answer</p><h3 class="h3" style="font-size:19px"><label for="a-${e.id}">${esc(e.question)}</label></h3><p class="small" style="margin:0 0 12px">${esc(e.help || '')}</p><textarea class="inp" id="a-${e.id}" name="answer" rows="3" maxlength="4000" placeholder="Your answer" required>${mine ? esc(mine.answer) : ''}</textarea>
     ${held.has(e.id) ? `<p class="small" style="margin:12px 0 0">The teacher’s answer appears here when the test after ${esc(w.one)} ${held.get(e.id)} closes.</p><button type="submit" class="btn out" style="margin-top:12px">${mine ? 'save my answer again' : 'save my answer'}</button>` : mine ? `<div class="card flat" style="margin-top:12px"><p class="ch">teacher’s answer</p><p class="fg2" style="margin:0">${esc(e.model)}</p></div><button type="submit" class="btn out" style="margin-top:12px">save my answer again</button>` : '<button type="submit" class="btn out" style="margin-top:12px">save and show the teacher’s answer</button>'}</form>`;
  }).join('');
  const myRating = M.myModuleRating(ctx.user, n);
  const media = (url, label) => url ? `<a class="ph" href="${esc(url)}" rel="noopener" style="text-decoration:none">${label === 'recording' ? I.play : ''} open the ${label}</a>` : `<div class="ph" role="img" aria-label="${label} not published yet">${label === 'recording' ? I.play : ''}[${label} not published yet]</div>`;
  return `<div class="wrap page"><p class="eyebrow"><a href="/study" style="color:var(--muted)">study</a> / module ${pad(n)}</p>
   <div class="chips" style="margin-bottom:14px">${prac.studied ? stat('ok', 'studied') : ''}${ag('tutor')}</div>
   <h1 class="h1">${esc(title)}</h1><p class="lede" style="margin-bottom:32px">${esc(mc.intro)}</p>
   <h2 class="h2">Key ideas</h2><div class="cols" style="--b:300px;gap:14px">${mc.ideas.map((d, i) => `<div class="card"><p class="ch" style="margin-bottom:6px">idea-${i + 1}</p><h3 class="h3">${esc(d.title)}</h3><p class="fg2" style="margin:0;font-size:15px">${esc(d.text)}</p></div>`).join('')}</div>
   <div class="section"><h2 class="h2">Slides and recording</h2><div class="cols" style="--b:320px;gap:14px"><div>${media(mc.slides, 'slides')}</div><div>${media(mc.recording, 'recording')}</div></div></div>
   <div class="section"><div class="sechead"><h2 class="h2">Practice exercises</h2><p class="small">Practice answers are kept for you only and count towards no grade.</p></div><div class="stack" style="gap:14px">${exHtml}</div></div>
   <form method="post" action="/study/${n}/rate" class="section card"><p class="ch">how clear was this module? <span class="r">@analyst</span></p><div class="scale" role="radiogroup" aria-label="Clarity from 1 to 5">${[1, 2, 3, 4, 5].map(v => `<label><input type="radio" name="clarity" value="${v}" required${myRating && myRating.clarity === v ? ' checked' : ''}><span>${v}</span></label>`).join('')}</div><div class="scale-lbl"><span>not clear</span><span>very clear</span></div><div class="row" style="margin-top:12px"><button type="submit" class="btn out">${myRating ? 'change my rating' : 'send rating'}</button></div></form>
   </div>`;
}

// ---------- Submit projects ----------
function rulesMarkup(prog) {
  return `<div class="card"><p class="ch">project rules of your program</p><div class="stack" style="gap:10px;font-size:15px">${prog.projectRules.map(r => `<p class="fg2" style="margin:0">${esc(r)}</p>`).join('')}</div></div>`;
}
// The check passes the spread of the work when the commits span at least 14
// days on at least 5 different days (server/reviewer.js). A student once took
// the example's numbers for a required count (owner, 20 December 2026).
const SPREAD_RULE = 'The work is spread over time when your commits fall on at least 5 different days over at least 2 weeks. There is no required number of commits, and more commits never count against you.';
const SAMPLE_CHECK = { passed: 4, warnings: 1, failed: 1, results: [
  { state: 'ok', title: 'The repository is public.' }, { state: 'ok', title: 'A context file, CLAUDE.md, is in the root folder.' },
  { state: 'ok', title: 'The work is spread over time.', detail: '23 commits on 14 days over 5 weeks.' },
  { state: 'warn', title: 'Commit messages say what changed.', detail: '6 of 23 messages are a single word, such as "fix" or "update".' },
  { state: 'bad', title: 'Tests exist.', detail: 'No test files or test folder were found.' },
  { state: 'ok', title: 'The README explains how to run the project.' }] };

export function projectsPage(ctx) {
  if (!signedIn(ctx)) {
    return `<div class="wrap page">${head('check projects', 'Submit projects', `Your program may ask you to build projects. You link the public repository of each project, ${agS('reviewer')} checks its structure and history and explains every failed check, and your teacher grades the work itself.`, ag('reviewer'))}
     ${steps([['Link the repository', 'Paste the link to the public repository of your project.'], ['@reviewer checks it', 'The check looks at access, the context file, the history of commits, tests and the README.'], ['Fix and check again', 'Every failed check comes with an explanation. You can run the check again at any time.'], ['Your teacher grades', 'The check never grades. Your teacher grades the work itself.']])}
     <div class="cols section" style="align-items:flex-start"><div style="--b:460px;flex:999 1 460px">${exFrame('the check of a made-up project', checkLogMarkup(SAMPLE_CHECK))}</div><div class="card" style="--b:300px"><p class="ch">what @reviewer checks</p>${SAMPLE_CHECK.results.map(c => `<p class="status fg2" style="margin:0 0 10px;align-items:flex-start;font-size:15px"><span style="color:var(--accent);margin-top:2px">${I.check}</span>${esc(c.title)}</p>`).join('')}<p class="fg2" style="margin:4px 0 0;font-size:15px">${esc(SPREAD_RULE)}</p></div></div>
     ${signStrip('Sign in to submit your repositories and see your checks.', ['the project rules of your program', 'a check of each repository whenever you ask', 'feedback from @reviewer on every failed check', 'the history of your checks'])}</div>`;
  }
  const d = studentData(ctx);
  // Only the projects of the student's program: 2 at HIT, the Tribunal alone
  // at Plaksha (decision of 9 December 2026).
  const kinds = M.projectKinds(d.g.programme);
  const kind = kinds.includes(ctx.query.kind) ? ctx.query.kind : kinds[0] || 'own';
  const spec = (d.prog.projects || []).find(p => p.kind === kind) || {};
  const pr = d.projs[kind];
  const NAMES = { own: 'individual project', tribunal: 'tribunal' };
  const label = k => { const s = M.projectState(d.projs[k]); return s === 'failed' ? `${d.projs[k].last.failed} failed` : { none: 'not submitted', submitted: 'not checked', passed: 'passed', warning: 'warning' }[s]; };
  const err = ctx.query.e ? `<p class="alert">${esc(ctx.query.e)}</p>` : '';
  const appField = spec.deployed ? `<label class="f" for="app" style="margin-top:12px">address of the deployed application</label><input class="inp" id="app" name="app" type="url"${spec.addressRequired ? ' required' : ''} value="${pr.project && pr.project.app_url ? esc(pr.project.app_url) : ''}" placeholder="https://your-tribunal.example.com" style="font-family:var(--mono);font-size:14.5px">` : '';
  const form = `<form method="post" action="/projects/submit" style="margin-bottom:20px"><input type="hidden" name="kind" value="${kind}"><label class="f" for="repo">public repository link</label><input class="inp" id="repo" name="repo" required value="${pr.project ? esc(pr.project.repo) : ''}" placeholder="https://github.com/name/project" style="font-family:var(--mono);font-size:14.5px">${appField}<div class="row" style="margin-top:12px"><button type="submit" class="btn pri">${pr.project ? 'Save and run the check' : 'Submit and check'}</button><span class="small" style="font-size:13px">The check takes a few seconds.</span></div></form>`;
  // Deadlines are written in the program's time zone (tz.js).
  const deadlines = (spec.deadlines || []).map(x => { const [dd, tt] = x.at.split('T'); return { ...x, iso: israelToIso(dd, tt) }; });
  const dueCard = deadlines.length ? `<div class="card hl"><p class="ch">deadlines</p>${deadlines.map(x => `<div class="li" style="align-items:flex-start"><div class="t"><b style="font-size:15px">${esc(x.title)} · ${esc(dayLabel(x.iso))}, ${esc(timeLabel(x.iso))}</b><span>${esc(x.text)}</span></div>${Date.parse(x.iso) < Date.now() ? '<span class="chip">passed</span>' : ''}</div>`).join('')}<p class="note">Times are ${esc(zoneName())}.</p></div>` : '';
  // Closed submissions show what the student handed in, and no form (decision of
  // 30 December 2026).
  const closed = M.submissionsClosed(ctx.user.id, d.g.id, kind);
  const due = deadlines.at(-1);
  const sent = pr.project ? [pr.project.repo, pr.project.app_url].filter(Boolean).map(u => `<p style="margin:8px 0 0"><a href="${esc(u)}" rel="noopener" class="mono" style="font-size:14px;overflow-wrap:anywhere">${esc(u)}</a></p>`).join('') : '';
  const closedCard = `<div class="card hl" style="margin-bottom:20px"><p style="margin:0">Submissions for the ${kind === 'own' ? 'individual project' : 'Tribunal'} are closed.${due ? ` The deadline was ${esc(new Date(due.iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', timeZone: zoneOfProgramme(d.g.programme) }))} at ${esc(timeLabel(due.iso))} ${esc(zoneName())}.` : ''}</p>${sent}</div>`;
  const body = pr.last
    ? checkLogMarkup(pr.last) + `<div class="card flat" style="margin-top:20px"><p class="ch">feedback from @reviewer</p><p class="fg2" style="margin:0">${esc(pr.last.feedback || '')}</p></div><p class="small" style="margin-top:12px">The check looks at the structure and history of the repository only. Mikael Gorsky grades the work itself.</p>`
    : `<div class="card dash"><p class="ch">no check yet</p><p class="fg2" style="margin:0">Submit the link when the repository is ready. @reviewer runs the checks at once.</p></div>`;
  const hist = pr.history.length ? `<div class="card"><p class="ch">earlier checks</p><div class="log">${pr.history.map(h => `<div class="l"><span class="x">${esc(fmtDate(h.at))}</span><span class="muted">${h.passed} passed · ${h.warnings} warning · ${h.failed} failed</span></div>`).join('')}</div></div>` : '';
  const tab = k => `<a role="tab" aria-selected="${kind === k}" href="/projects?kind=${k}" style="text-decoration:none;display:inline-flex;align-items:center;min-height:46px;padding:0 16px;font-family:var(--mono);font-size:14px;color:${kind === k ? 'var(--fg)' : 'var(--muted)'};border-bottom:2px solid ${kind === k ? 'var(--accent)' : 'transparent'};margin-bottom:-1px">${NAMES[k]} · ${label(k)}</a>`;
  return `<div class="wrap page">${head(`check ${kind === 'own' ? 'individual-project' : 'tribunal'}`, 'Submit projects', `Link the public repository of ${kinds.length > 1 ? 'each project' : 'your project'}. ${agS('reviewer')} checks its structure and history and explains every failed check. The teacher grades the work itself.`)}
   ${kinds.length > 1 ? `<div class="tabs" role="tablist" aria-label="Projects">${kinds.map(tab).join('')}</div>` : ''}
   <div class="cols" style="align-items:flex-start;gap:28px"><div style="--b:560px;flex:999 1 560px">${closed ? closedCard : err + form}${closed && !pr.last ? '' : body}</div><div class="stack" style="flex:1 1 280px">${dueCard}${rulesMarkup(d.prog)}${hist}</div></div></div>`;
}

// ---------- Exam finale ----------
export function noExamPage(ctx) {
  const home = ctx.role === 'teacher' ? '/teacher/progress' : '/program';
  return `<div class="wrap page" style="max-width:820px">${head('exam --status', 'No final exam', 'Your program has no final exam. My program describes how your grade is made up.')}<a class="btn sec" href="${home}">Open My program</a></div>`;
}
const SAMPLE_READY = [
  { state: 'ok', title: 'Study the modules taught so far', text: '8 of 8 studied' }, { state: 'ok', title: 'Answer at least 80% of the quizzes after the classes', text: '95% answered' },
  { state: 'warn', title: 'Reach 70% in practice for each part', text: 'part 1: 82%, part 2: 64%' }, { state: 'bad', title: 'Individual project passes every check', text: '1 check failed' },
  { state: 'none', title: 'Tribunal submitted and passes every check', text: 'not submitted' }, { state: 'ok', title: 'Take at least 1 practice exam', text: '1 taken, score 72%' }];

export function examPage(ctx) {
  if (!signedIn(ctx)) {
    return `<div class="wrap page">${head('exam --status', 'Exam finale', `Your program ends with a final exam. Before it, ${agS('examiner')} shows how ready you are, condition by condition, and runs practice exams on the modules taught so far.`, ag('examiner'))}
     ${steps([['Follow your readiness', '@examiner checks your modules, quiz answers, practice results and projects against the conditions for the exam.'], ['Practice', 'Practice exams of about 20 questions show where you are weak. They never count towards the grade.'], ['Sit the exam', 'Part A has closed questions. In part B you direct an agent on a small task and submit the session record.'], ['Your teacher grades', '@examiner marks the closed questions. Your teacher reviews every exam and sets the mark.']])}
     <div class="cols section" style="align-items:flex-start"><div style="--b:440px;flex:999 1 440px">${exFrame('readiness for the exam', readyMarkup(SAMPLE_READY))}</div><div style="--b:320px">${examMarkup()}</div></div>
     ${signStrip('Sign in to see your readiness and take practice exams.', ['your readiness for the exam, condition by condition', 'practice exams on the modules taught so far', 'the date, format and rules of your exam'])}</div>`;
  }
  const d = studentData(ctx);
  return `<div class="wrap page">${head('exam --status', 'Exam finale', 'Follow your readiness for the final exam, take practice exams, and find everything about the exam day.', ag('examiner') + '<span class="sample">draft format</span>')}
   <div class="cols" style="align-items:flex-start"><div style="--b:440px;flex:999 1 440px">${readyMarkup(d.ready.conds)}</div>
   <div class="stack" style="flex:1 1 320px">${examMarkup()}<div class="card"><p class="ch">practice exam</p><p class="fg2" style="margin:0 0 12px">Practice exams of 20 questions on the modules taught so far open later in the course. Practice scores never count towards the grade.</p><button type="button" class="btn sec wide" disabled>Practice exams open later</button></div></div></div>
   <div class="section card"><p class="ch">rules for the exam day <span class="r">draft</span></p><div class="cols" style="--b:240px;gap:16px">
   ${[['Sign in', 'Sign in with the same address you use in the course.'], ['Tools', 'In part B you may use the agent tools that your teacher allows.'], ['Record', 'Keep the full record of your session with the agent. It is part of your answer.'], ['Questions', 'During the exam, ask the teacher, not @tutor. The tutor is closed during the exam.']].map(x => `<div><p style="margin:0 0 4px;font-weight:800">${x[0]}</p><p class="fg2" style="margin:0;font-size:15px">${x[1]}</p></div>`).join('')}
   </div></div></div>`;
}

// ---------- My progress ----------
export function progressPage(ctx) {
  const w = W(ctx);
  if (!signedIn(ctx)) {
    const ME = [80, 70, 90, 60, 80, 50, 80, 90], BEF = [33, 33, 67, 0, 33, 33, 67, 33], GRP = [72, 68, 77, 61, 70, 58, 71, 75];
    const ex = tilesMarkup({ w, answered: '99<small> of 104</small>', answeredSub: '95% · group average 85%', score: '75%', scoreSub: `before ${w.many} 37% · group average 69%`, practice: '75%', practiceSub: 'part 1: 82% · part 2: 64%', modules: '8<small> of 19</small>', modulesSub: 'module 9 in progress', projects: '0<small> of 2</small>', projectsSub: 'individual: 1 failed · tribunal: not yet', ready: '3<small> of 6</small>' }, hasExam('ase'))
      + `<div class="card" style="margin-top:16px"><p class="ch">quiz score by ${w.one} <span class="r">before and after, you and your group</span></p>${scoreLegend}${scoreChart(ME, BEF, GRP, ME.map((_, i) => w.abbr + (i + 1)))}</div>`;
    return `<div class="wrap page">${head('progress --me', 'My progress', 'This page shows how you are doing in your program, set against the average of your group. Only you see your own figures.', ag('analyst'))}
     ${exFrame('the progress of a student', ex)}
     <div class="cols section"><div class="card" style="--b:300px"><p class="ch">what the page shows</p><div class="ticks" style="margin:0">${[`your quiz scores before and after each ${w.one}`, 'the modules you have studied and your practice results', 'the checks of your projects', 'your readiness for the exam', 'messages from your agents on what to do next'].map(t => `<p>${I.check}<span>${t}</span></p>`).join('')}</div></div>
     <div class="card" style="--b:300px"><p class="ch">your ratings</p><h3 class="h3">Your ratings</h3><p class="fg2" style="margin:0;font-size:15px">You see your own ${w.one} ratings beside the group average. Ratings never affect grades.</p></div></div>
     ${signStrip('Sign in to see your own progress.', [`your figures for every ${w.one}, module and project${hasExam('ase') ? ' and practice exam' : ''}`, 'your figures set against the average of your group', 'suggestions from @tutor, @reviewer and @examiner'])}</div>`;
  }
  const d = studentData(ctx);
  const info = groupInfo(ctx);
  const groupEng = M.avg(d.matrix.people.map(p => M.personLive(d.matrix, p.id).eng));
  const groupScore = M.avg(d.avgs.map(a => a.score));
  const withContent = Object.keys(d.prac).map(Number);
  const studied = withContent.filter(n => d.prac[n].studied).length;
  const pa = M.partAccuracy(d.prac, d.g.programme);
  const prAcc = M.avg(Object.values(d.prac).map(p => p.accuracy));
  const kinds = M.projectKinds(d.g.programme);
  const PN = { own: 'individual project', tribunal: 'Tribunal' };
  const states = Object.fromEntries(kinds.map(k => [k, M.projectState(d.projs[k])]));
  const passing = kinds.filter(k => states[k] === 'passed').length;
  const tilesHtml = tilesMarkup({ w,
    answered: `${d.live.answered}<small> of ${d.live.opened}</small>`, answeredSub: d.live.eng == null ? `no ${w.many} held yet` : `${d.live.eng}%${groupEng == null ? '' : ` · group average ${Math.round(groupEng)}%`}`,
    score: d.live.score == null ? '–' : `${d.live.score}%`, scoreSub: [d.live.beforeScore == null ? '' : `before ${w.many} ${d.live.beforeScore}%`, groupScore == null ? '' : `group average ${Math.round(groupScore)}%`].filter(Boolean).join(' · '),
    practice: prAcc == null ? '–' : `${Math.round(prAcc)}%`, practiceSub: Object.entries(pa).map(([k, v]) => `part ${k}: ${v}%`).join(' · '),
    modules: `${studied}<small> of ${d.prog.modules.length}</small>`, modulesSub: `${withContent.length} with study pages so far`,
    projects: `${passing}<small> of ${kinds.length}</small>`, projectsSub: kinds.map(k => `${k === 'own' ? 'individual' : 'tribunal'}: ${states[k] === 'none' ? 'not yet' : states[k]}`).join(' · '),
    ready: `${d.ready.met}<small> of ${d.ready.conds.length}</small>`,
  }, hasExam(d.g.programme));
  const labels = d.matrix.lessons.map(l => w.abbr + l.number);
  const msgs = [];
  const weak = withContent.filter(n => d.prac[n].accuracy != null && d.prac[n].accuracy < 70)[0];
  if (weak) msgs.push(['tutor', `Your practice score on module ${weak} was ${d.prac[weak].accuracy}%. Read its key ideas again before the next ${w.one}.`]);
  for (const k of kinds) {
    const f = d.projs[k].last && d.projs[k].last.failed;
    if (f) msgs.push(['reviewer', `Your ${PN[k]} has ${f} failed check${f > 1 ? 's' : ''}. Fix ${f > 1 ? 'them' : 'it'} and run the check again.`]);
    if (states[k] === 'none') msgs.push(['reviewer', `You have not submitted your ${PN[k]} yet.`]);
  }
  if (hasExam(d.g.programme)) msgs.push(['examiner', `You meet ${d.ready.met} of ${d.ready.conds.length} exam conditions.`]);
  for (const o of Q.openQuizzesFor(ctx.user.id, d.g.id)) {
    const done = Object.keys(Q.myQuizAnswers(ctx.user.id, o.lesson.id, o.kind)).length;
    if (done < o.items.length) msgs.push(['proctor', `The quiz ${o.kind} ${w.one} ${o.lesson.number} is open until ${dayLabel(new Date(o.closes).toISOString())}, ${timeLabel(new Date(o.closes).toISOString())}. You have answered ${done} of ${o.items.length} questions.`]);
  }
  const toRate = M.lessonToRate(ctx.user);
  if (toRate && !toRate.mine) msgs.push(['analyst', `You have not rated ${w.one} ${toRate.lesson.number} yet. It takes a few seconds.`]);
  const mods = d.prog.modules.map(m => {
    const p = d.prac[m.n];
    const c = p && p.studied ? 'm-done' : p && p.done ? 'm-now' : 'm-open';
    const tip = `Module ${m.n}: ${m.title}\n${!p ? 'study page not ready' : p.studied ? `studied${p.accuracy != null ? `, practice ${p.accuracy}%` : ''}` : p.done ? 'in progress' : 'not started'}`;
    return p ? `<a href="/study/${m.n}" class="${c}" data-tip="${esc(tip)}">${pad(m.n)}</a>` : `<span class="${c}" data-tip="${esc(tip)}">${pad(m.n)}</span>`;
  }).join('');
  const less = d.matrix.lessons.map((l, i) => `<div class="li" style="padding:9px 0"><span class="n">L${l.number}</span><span style="flex:1 1 140px;min-width:0">${squares(d.live.cells[i].answered, l.opened)}</span><span class="mono small">${d.live.cells[i].answered} / ${l.opened} · group ${d.avgs[i].avgAnswered.toFixed(1)}</span></div>`).join('');
  const rated = M.ratingsByLesson(d.g.id);
  const rates = rated.map(r => { const mine = M.myLessonRating(ctx.user.id, r.id); return `<tr><td class="m">${r.number}</td><td>${esc(lessonTitle(d.g.programme, r))}</td><td class="m">${mine ? mine.rating + ' / 5' : '<a href="/class">rate now</a>'}</td><td class="m">${r.n >= M.MIN_GROUP ? r.avg.toFixed(1) + ' / 5' : 'fewer than 5 ratings'}</td></tr>`; }).join('');
  return `<div class="wrap page">${head('progress --me', 'My progress', `${info.who ? esc(info.who) + ' · ' : ''}${esc(d.prog.title)} · ${esc(info.instS)} · group ${esc(info.group)}`, ag('analyst'))}
   ${tilesHtml}
   <div class="cols section" style="align-items:flex-start"><div class="card" style="--b:520px;flex:999 1 520px"><p class="ch">quiz score by ${w.one} <span class="r">before and after, you and your group</span></p>
   ${labels.length ? `${scoreLegend}${scoreChart(d.live.scores, d.live.beforeScores, d.avgs.map(a => a.score), labels, w)}<details class="data"><summary>show as a table</summary><div class="scroll"><table class="tbl"><thead><tr><th>${w.one}</th><th>you before</th><th>you after</th><th>group after</th></tr></thead><tbody>${d.matrix.lessons.map((l, i) => `<tr><td class="m">${l.number}</td><td class="m">${d.live.beforeScores[i] == null ? '–' : d.live.beforeScores[i] + '%'}</td><td class="m">${d.live.scores[i] == null ? '–' : d.live.scores[i] + '%'}</td><td class="m">${d.avgs[i].score == null ? '–' : d.avgs[i].score + '%'}</td></tr>`).join('')}</tbody></table></div></details>` : '<p class="fg2" style="margin:0">The chart appears when the first quiz closes.</p>'}</div>
   <div class="card" style="flex:1 1 320px"><p class="ch">from your agents</p><div class="log">${msgs.map(x => `<div class="l"><span class="a">@${x[0]}</span><span class="x">${esc(x[1])}</span></div>`).join('')}</div></div></div>
   <div class="cols section" style="align-items:flex-start"><div class="card" style="--b:360px"><p class="ch">modules <span class="r">${d.prog.modules.length}</span></p><div class="mods">${mods}</div><div class="heatkey"><span><i style="background:var(--accent)"></i>studied</span><span><i style="border:2px solid var(--accent);box-sizing:border-box"></i>in progress</span><span><i style="border:1px solid var(--line);box-sizing:border-box"></i>not started</span></div></div>
   <div class="card" style="--b:360px"><p class="ch">quiz questions answered <span class="r">per ${w.one}</span></p>${less || '<p class="fg2" style="margin:0">No quiz has closed yet.</p>'}</div></div>
   ${rated.length ? `<div class="section card"><p class="ch">your ${w.one} ratings <span class="r">visible only to you</span></p><p class="fg2" style="margin:0 0 12px;font-size:15px">Here you can compare them with the average of your group, which appears once 5 students have rated a ${w.one}.</p><div class="scroll"><table class="tbl" style="min-width:560px"><thead><tr><th>${w.one}</th><th>module</th><th>your rating</th><th>group average</th></tr></thead><tbody>${rates}</tbody></table></div></div>` : ''}
   </div>`;
}

// ---------- The onboarding questionnaire ----------
// Decision of 9 December 2026. The same markup serves the student, who fills
// it in, and the teacher, who sees it read-only and never fills it.

export function questionnaireMarkup({ prev = {}, readOnly = false } = {}) {
  const qn = questionnaire();
  let n = 0;
  const qs = qn.questions.map(q => {
    n++;
    const sec = q.section ? `<p class="ch" style="margin:26px 0 12px">${esc(q.section)}</p>` : '';
    const label = `<span class="mono small" style="display:block;margin:0 0 6px">question ${n} of ${qn.questions.length}${q.type === 'many' ? ' · choose all that apply' : q.type === 'text' ? ' · optional' : ''}</span><b>${esc(q.text)}</b>`;
    if (q.type === 'text') {
      return `${sec}<fieldset class="qz"><legend>${label}</legend><textarea class="inp" name="${q.id}" rows="3" maxlength="1000" aria-label="${esc(q.text)}"${readOnly ? ' disabled' : ''}>${esc(prev[q.id] || '')}</textarea></fieldset>`;
    }
    const type = q.type === 'one' ? 'radio' : 'checkbox';
    const was = v => (q.type === 'one' ? prev[q.id] === v : (prev[q.id] || []).includes(v));
    const opts = q.options.map(o => `<label class="opt"><input type="${type}" name="${q.id}" value="${esc(o)}"${was(o) ? ' checked' : ''}${readOnly ? ' disabled' : ''}><span>${esc(o)}</span></label>`).join('');
    return `${sec}<fieldset class="qz"><legend>${label}</legend>${opts}</fieldset>`;
  }).join('');
  const body = `<p class="ch">onboarding questionnaire <span class="r">@analyst</span></p><h2 class="h2" style="font-size:24px">${esc(qn.title)}</h2><p class="fg2" style="margin:0 0 8px">${esc(qn.intro)}</p>${qs}
   <div class="row" style="margin-top:6px"><button type="${readOnly ? 'button' : 'submit'}" class="btn pri"${readOnly ? ' disabled' : ''}>Send my answers</button></div>`;
  return readOnly ? `<div class="card hl">${body}</div>` : `<form method="post" action="/onboarding" class="card hl">${body}</form>`;
}

export function onboardingPage(ctx, prev = {}, err = '') {
  return `<div class="wrap page">${head('analyst --onboarding', 'Getting to know you', 'Your teacher asks every new student these questions once, to shape the course for the group.', ag('analyst'))}
   ${err ? `<p class="flash" role="alert">${esc(err)}</p>` : ''}<div class="section">${questionnaireMarkup({ prev })}</div></div>`;
}

// The card at the top of every student page until the questionnaire is answered.
export function onboardingCard() {
  return `<div class="wrap" style="padding-top:20px"><div class="card hl row" style="justify-content:space-between;gap:14px"><div style="flex:1 1 320px"><p class="ch" style="margin:0 0 6px">onboarding questionnaire</p><p class="fg2" style="margin:0">Your teacher asks every new student 16 short questions, to shape the course for your group. It takes about 5 minutes.</p></div><a class="btn pri" href="/onboarding">Answer the questions</a></div></div>`;
}
