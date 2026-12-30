// The request handler: sessions, the routes and the security rules that apply
// to every request. server/main.js starts it; the tests start it on a free port.
import fs from 'node:fs';
import { config, secureCookies } from './config.js';
import { all, get, run, now, log, setting, setSetting, lastInitial } from './db.js';
import { COOKIE, createSession, sessionUser, endSession, admit, demoLogin, googleStart, googleFinish, applyProfile, normEmail, claimListed } from './auth.js';
import { layout, HOME } from './html.js';
import { programme, hasExam, words } from './content.js';
import * as M from './model.js';
import * as Q from './quiz.js';
import * as P from './pages/public.js';
import * as S from './pages/student.js';
import * as T from './pages/teacher.js';
import * as MP from './pages/models.js';
import { setModel, modelFor, USES } from './aiuse.js';
import { startBench, runAwaitingDecision, completeModels, recordDecision } from './bench.js';
import * as A from './pages/account.js';
import * as O from './onboarding.js';
import { resetDemo } from './demo.js';
import { readPermitCsv, readPermitList, isEmail } from './csv.js';
import { parseRepo, checkRepository } from './reviewer.js';
import { aiAvailable, askTutor, groupThemes } from './ai.js';
import { askHelper, cleanTurns, HELPER_DAILY } from './helper.js';
import { overBudget, allowMore, stopAi, dismissAlerts } from './spend.js';
import { markNoticeSent, cancelNotice } from './retention.js';
import { serveAsset } from './assets.js';
import * as J from './join.js';
import * as C from './codes.js';
import { useZone, zoneOfProgramme } from './tz.js';
import { scheduleContext, importSchedule } from './schedule.js';
import { mailConfigured, sendMail } from './mail.js';
import { isSpam } from './spam.js';
import * as F from './files.js';
import * as K from './studentkeys.js';
import { keysPage, confirmPage } from './pages/keys.js';
import crypto from 'node:crypto';

export const MOVED_FROM = ['school.mgorsky.net', 'www.theagentic.work'];
const STU = ['student', 'demo'];
const TEACHER = ['teacher'];

// ---------- small helpers ----------
const one = v => (Array.isArray(v) ? v[0] : v);
const arr = v => (v == null ? [] : Array.isArray(v) ? v : [v]);
const str = (v, max = 4000) => String(one(v) ?? '').trim().slice(0, max);

function parseCookies(h) {
  const o = {};
  for (const part of String(h || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) o[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return o;
}
function cookie(name, value, maxAge) {
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureCookies() ? '; Secure' : ''}`;
}
function parseForm(text) {
  const o = {};
  for (const [k, v] of new URLSearchParams(text)) o[k] = k in o ? [].concat(o[k], v) : v;
  return o;
}
function readBody(req, limit = 2e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('The request is too large.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
function clientIp(req) {
  return String(req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket.remoteAddress || '';
}

// A form may be sent only from the site itself. The session cookie is also
// SameSite=Lax, so this is a second guard against requests from other sites.
function sameOrigin(req) {
  const o = req.headers.origin || (req.headers.referer ? (() => { try { return new URL(req.headers.referer).origin; } catch { return 'null'; } })() : null);
  if (!o) return true;
  if (o === 'null') return false;
  let host;
  try { host = new URL(o).host; } catch { return false; }
  const allowed = [req.headers['x-forwarded-host'], req.headers.host, new URL(config.baseUrl).host].filter(Boolean);
  return allowed.includes(host);
}

const hits = new Map();
function limited(key, max, ms) {
  const t = Date.now();
  const list = (hits.get(key) || []).filter(x => t - x < ms);
  list.push(t);
  hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > max;
}

const SECURITY = {
  'content-security-policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; object-src 'none'; frame-ancestors 'self'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'same-origin',
  'permissions-policy': 'camera=(), microphone=(), geolocation=()',
};

// ---------- routes ----------
const routes = [];
function on(method, pattern, opts, fn) {
  const re = pattern instanceof RegExp ? pattern : new RegExp(`^${pattern}$`);
  routes.push({ method, re, opts, fn });
}

// School pages, open to everyone.
on('GET', '/', { title: 'Home' }, ctx => P.home(ctx));
on('GET', '/agents', { title: 'The agents' }, ctx => P.agents(ctx));
on('GET', '/privacy', { title: 'Privacy notice' }, ctx => P.privacy(ctx));
on('GET', '/contact', { title: 'Contact us' }, ctx => P.contact(ctx));
on('POST', '/contact', {}, ctx => {
  const email = normEmail(str(ctx.form.email, 200));
  const body = str(ctx.form.body, 4000);
  if (!isEmail(email) || !body) return { redirect: '/contact?e=1' };
  if (limited(`contact:${ctx.ip}`, 5, 3600e3)) return { redirect: '/contact?e=1', flash: 'You have sent several messages in the last hour. Please wait before you send another.' };
  const topics = ['Registration and signing in', 'My program', 'Something else'];
  const topic = topics.includes(str(ctx.form.topic)) ? str(ctx.form.topic) : 'Something else';
  const name = str(ctx.form.name, 120) || null;
  const spam = isSpam({ email, body, trap: str(ctx.form.company, 200), signedIn: ctx.role === 'student' || ctx.role === 'teacher' }) ? 1 : 0;
  run('INSERT INTO messages(name, email, topic, body, at, spam) VALUES(?, ?, ?, ?, ?, ?)', name, email, topic, body, now(), spam);
  if (!spam) {
    log('steward', 'passed a message from the Contact us page to the teacher');
    emailToTeacher({ name, email, topic, body });
  }
  return { redirect: '/contact?sent=1' };
});
// Every message that is not spam reaches the teacher's inbox by email, at the
// teacher's sign-in address, with Reply-To set to the sender (decision of
// 9 December 2026: messages sat unseen on the site). The address comes from
// the database, so it never appears in the public code.
function emailToTeacher(m) {
  for (const t of all("SELECT email FROM users WHERE role = 'teacher'")) {
    sendMail({ to: t.email, replyTo: m.email, subject: `Contact us: ${m.topic}`, text: contactMailText(m) });
  }
}
// The email to the teacher about a message from Contact us.
function contactMailText({ name, email, topic, body }) {
  return [`A message from the Contact us page of theagentic.work.`, '', `From: ${name || 'no name'} <${email}>`, `About: ${topic}`, '', body, '', 'Reply to this email to answer the sender.'].join('\n');
}
on('GET', '/signin', { title: 'Sign in' }, ctx => {
  if (ctx.role !== 'visitor') return { redirect: HOME[ctx.role] };
  if (ctx.query.c) {
    const p = C.pending(str(ctx.query.c, 40));
    if (!p || p.purpose !== 'signin') return { redirect: `/signin?e=${encodeURIComponent('This code has expired. Ask for a new one.')}` };
    return P.codePage(ctx, { action: '/auth/code/verify', token: p.token, email: p.email, emailed: Boolean(ctx.query.m), left: Number(ctx.query.left) || 0, eyebrow: 'sign-in', back: '/signin' });
  }
  return P.signin(ctx);
});
// Registration is open only through a link the teacher sends (decision of 13
// December 2026), so no page links here; a visitor is sent to Sign in, where an
// address on a list registers at its first sign-in. The page remains for the
// "You are registered" step after that first sign-in.
on('GET', '/register', { title: 'Register' }, ctx => {
  if (ctx.query.done && ctx.role !== 'visitor') return P.register({ ...ctx, programme: ctx.group ? programme(ctx.group.programme) : null });
  if (ctx.role !== 'visitor') return { redirect: HOME[ctx.role] };
  const q = new URLSearchParams(Object.entries(ctx.query).filter(([k]) => ['e', 'r', 'm'].includes(k)).map(([k, v]) => [k, String(v)])).toString();
  return { redirect: `/signin${q ? `?${q}` : ''}` };
});
on('GET', '/healthz', {}, () => ({ text: 'ok' }));
on('GET', /^\/join\/([a-z0-9-]{3,32})$/, { title: 'Register' }, (ctx, code) => {
  const g = J.linkOf(code);
  if (!g) return { status: 404, title: 'Not found', body: P.notFound() };
  if (ctx.role !== 'visitor') return { redirect: HOME[ctx.role] };
  if (ctx.query.c) {
    const p = C.pending(str(ctx.query.c, 40));
    if (!p || p.purpose !== `join:${code}`) return { redirect: `/join/${code}?e=${encodeURIComponent('This code has expired. Write your name and address again.')}` };
    return P.codePage(ctx, { action: `/join/${code}/verify`, token: p.token, email: p.email, emailed: Boolean(ctx.query.m), left: Number(ctx.query.left) || 0, eyebrow: 'register', back: `/join/${code}` });
  }
  const id = Number(ctx.query.q);
  const r = id && str(ctx.query.k, 40) === reqKey(id) ? get('SELECT * FROM join_requests WHERE id = ? AND group_id = ?', id, g.id) : null;
  return P.joinPage(ctx, g, code, r, r ? J.waitingText(g, r.email) : null, Boolean(ctx.query.m));
});

// Registration with a code (decision of 13 December 2026): the student writes
// a first name and an address, and types the code emailed to it, which proves
// the address is theirs before the request reaches the teacher. The limits keep
// anyone from flooding an address or the mailbox: 3 codes for an address in 15
// minutes, and 30 an hour for a connection, since a class shares the campus one.
on('POST', /^\/join\/([a-z0-9-]{3,32})$/, {}, async (ctx, code) => {
  const g = J.linkOf(code);
  if (!g) return { status: 404, title: 'Not found', body: P.notFound() };
  const first = str(ctx.form.first_name, 80), email = normEmail(str(ctx.form.email, 200));
  const back = m => ({ redirect: `/join/${code}?e=${encodeURIComponent(m)}&f=${encodeURIComponent(first)}&a=${encodeURIComponent(email)}` });
  if (!first) return back('Write your first name.');
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return back('Write a valid email address.');
  if (config.teacherEmails.includes(email)) return back('This address cannot register here.');
  if (limited(`code:${email}`, 3, 900e3) || limited(`code-ip:${ctx.ip}`, 30, 3600e3)) return back('Too many codes were asked for. Wait 15 minutes and try again.');
  const { token, emailed } = await C.sendCode(email, `join:${code}`, first);
  return { redirect: `/join/${code}?c=${token}${emailed ? '&m=1' : ''}` };
});
on('POST', /^\/join\/([a-z0-9-]{3,32})\/verify$/, {}, async (ctx, code) => {
  if (!J.linkOf(code)) return { status: 404, title: 'Not found', body: P.notFound() };
  const token = str(ctx.form.c, 40);
  const c = C.checkCode(token, str(ctx.form.code, 20));
  if (c.error === 'wrong') return { redirect: `/join/${code}?c=${token}&left=${c.left}` };
  if (c.error || c.purpose !== `join:${code}`) return { redirect: `/join/${code}?e=${encodeURIComponent('This code has expired. Write your name and address again.')}` };
  return signInAs(ctx, c.email, `join:${code}`, { first: c.firstName });
});

// ---------- sign-in ----------
// The page after a registration request names the request with a signed key,
// so that nobody can read another student's request by changing a number.
const reqKey = id => crypto.createHmac('sha256', config.sessionSecret).update(`join:${id}`).digest('hex').slice(0, 24);
async function signInAs(ctx, email, intent, profile) {
  // Through a registration link, an address on no list files a request that
  // waits for the teacher (decision of 9 December 2026). An address that is on
  // a list, a registered student or the teacher signs in as usual.
  if (String(intent || '').startsWith('join:')) {
    const code = intent.slice(5);
    const e = normEmail(email);
    const known = config.teacherEmails.includes(e) || get('SELECT 1 FROM permitted WHERE email = ?', e);
    if (!known && J.linkOf(code)) {
      const r = await J.requestJoin(e, code, profile);
      return { redirect: `/join/${code}?q=${r.request.id}&k=${reqKey(r.request.id)}${r.emailed ? '&m=1' : ''}` };
    }
  }
  const a = admit(email);
  if (a.refused) return { redirect: `/${intent === 'register' ? 'register' : 'signin'}?e=refused${a.token ? `&r=${a.token}` : ''}` };
  // The profile is stored only for an address that was admitted.
  await applyProfile(a.user.id, profile);
  const token = createSession(a.user.id);
  const role = a.user.role === 'teacher' ? 'teacher' : 'student';
  return { redirect: a.isNew ? '/register?done=1' : HOME[role], cookies: [cookie(COOKIE, token, 30 * 86400)] };
}
on('GET', '/auth/google', {}, ctx => {
  const url = googleStart(ctx.query.intent);
  return { redirect: url || '/signin' };
});
on('GET', '/auth/google/callback', {}, async ctx => {
  if (ctx.query.error) return { redirect: `/signin?e=${encodeURIComponent('Google sign-in was canceled.')}` };
  try {
    const { email, intent, profile } = await googleFinish(ctx.query);
    return await signInAs(ctx, email, intent, profile);
  } catch (e) {
    return { redirect: `/signin?e=${encodeURIComponent(e.message)}` };
  }
});
// The student names the address on the list after a refused sign-in
// (decision of 17 November 2026). The limits keep anyone from trying address
// after address: 5 tries for each refused sign-in, and 30 an hour for a
// connection, since a whole class may share the campus connection.
on('POST', '/auth/claim', {}, ctx => {
  const token = str(ctx.form.r, 64);
  if (limited(`claim:${token}`, 5, 3600e3) || limited(`claim-ip:${ctx.ip}`, 30, 3600e3)) return { redirect: `/register?e=refused&r=${encodeURIComponent(token)}&m=limit` };
  const c = claimListed(token, str(ctx.form.email, 200));
  if (c.error) return { redirect: c.error === 'expired' ? '/register?e=' + encodeURIComponent('This step has expired. Sign in with Google again.') : `/register?e=refused&r=${encodeURIComponent(token)}&m=${c.error}` };
  return signInAs(ctx, c.email, 'register');
});
// Sign-in with a code sent by email (decision of 13 December 2026), for a
// student whose address is on a group's list. The teacher signs in with Google.
on('POST', '/auth/code', {}, async ctx => {
  const email = normEmail(str(ctx.form.email, 200));
  const back = m => ({ redirect: `/signin?e=${encodeURIComponent(m)}&a=${encodeURIComponent(email)}` });
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return back('Write a valid email address.');
  const listed = !config.teacherEmails.includes(email) && get('SELECT 1 FROM permitted p JOIN groups g ON g.id = p.group_id WHERE p.email = ? AND g.is_demo = 0', email);
  if (!listed) return back('This address is not registered. Check that it is the address you registered with. If you have not registered yet, use the registration link your teacher sent you.');
  if (limited(`code:${email}`, 3, 900e3) || limited(`code-ip:${ctx.ip}`, 30, 3600e3)) return back('Too many codes were asked for. Wait 15 minutes and try again.');
  const { token, emailed } = await C.sendCode(email, 'signin');
  return { redirect: `/signin?c=${token}${emailed ? '&m=1' : ''}` };
});
on('POST', '/auth/code/verify', {}, async ctx => {
  const token = str(ctx.form.c, 40);
  const c = C.checkCode(token, str(ctx.form.code, 20));
  if (c.error === 'wrong') return { redirect: `/signin?c=${token}&left=${c.left}` };
  if (c.error || c.purpose !== 'signin') return { redirect: `/signin?e=${encodeURIComponent('This code has expired. Ask for a new one.')}` };
  return signInAs(ctx, c.email, 'signin');
});
on('POST', '/auth/dev', {}, ctx => {
  if (!config.devLogin) return { status: 404, title: 'Not found', body: P.notFound() };
  return signInAs(ctx, str(ctx.form.email, 200), str(ctx.form.intent));
});
on('POST', '/auth/demo', {}, ctx => {
  if (limited(`demo:${ctx.ip}`, 10, 600e3)) return { redirect: '/signin?e=demo' };
  const user = demoLogin(str(ctx.form.login, 40), one(ctx.form.password));
  if (!user) return { redirect: '/signin?e=demo' };
  run('INSERT INTO demo_visits(path, at) VALUES(?, ?)', '/auth/demo', now());
  return { redirect: '/program', cookies: [cookie(COOKIE, createSession(user.id), 30 * 86400)] };
});
// ---------- my account ----------
// The name in the header opens this page, which also holds Sign out
// (decision of 31 October 2026).
on('GET', '/account', { title: 'My account' }, ctx => A.accountPage(ctx));
// A student downloads everything the site keeps about them, as one JSON file
// (decision of 20 November 2026).
on('GET', '/account/data.json', { roles: ['student', 'demo'] }, ctx => ({
  text: JSON.stringify(M.myData(ctx.user), null, 2), type: 'application/json; charset=utf-8',
  headers: { 'content-disposition': 'attachment; filename="my-saw-data.json"', 'cache-control': 'no-store' },
}));
on('POST', '/account', { roles: ['student', 'demo', 'teacher'] }, ctx => {
  // Names are saved even when empty, so that neither the list nor Google
  // fills them again: the user decides their own name.
  // A student keeps only the first letter of the last name (decision of
  // 20 November 2026); the teacher keeps the whole name.
  const last = ctx.role === 'teacher' ? str(ctx.form.last_name, 80) : (lastInitial(ctx.form.last_name) ?? '');
  run('UPDATE users SET first_name = ?, last_name = ?, comment = ? WHERE id = ?',
    str(ctx.form.first_name, 80), last, str(ctx.form.comment, A.COMMENT_MAX) || null, ctx.user.id);
  return { redirect: '/account', flash: 'Your account is saved.' };
});
// A photo is open to its owner and to the teacher, and to nobody else.
on('GET', /^\/photo\/(\d+)$/, { roles: ['student', 'demo', 'teacher'] }, (ctx, id) => {
  if (ctx.role !== 'teacher' && Number(id) !== ctx.user.id) return { status: 404, title: 'Not found', body: P.notFound() };
  const ph = get('SELECT type, data FROM user_photos WHERE user_id = ?', Number(id));
  if (!ph) return { status: 404, text: 'No photo' };
  return { text: Buffer.from(ph.data), type: ph.type, headers: { 'cache-control': 'private, max-age=3600' } };
});
on('POST', '/auth/signout', {}, ctx => {
  endSession(ctx.cookies[COOKIE]);
  return { redirect: '/', cookies: [cookie(COOKIE, '', 0), cookie(VIEW, '', 0)] };
});

// ---------- the student side ----------
// The teacher has his own version of each section under /teacher.
const toTeacher = k => ctx => (ctx.role === 'teacher' ? { redirect: `/teacher/${k}${ctx.groupQuery}` } : null);
// The address used British spelling until 31 October 2026; old links still work.
on('GET', '/programme', {}, () => ({ redirect: '/program' }));
on('GET', '/program', { title: 'My program' }, ctx => toTeacher('progress')(ctx) || S.programmePage(ctx));
on('GET', '/class', { title: 'Test your understanding' }, ctx => toTeacher('class')(ctx) || S.classPage(ctx));
on('GET', '/study', { title: 'Study alone' }, ctx => toTeacher('study')(ctx) || S.studyPage(ctx));
on('GET', '/projects', { title: 'Submit projects' }, ctx => toTeacher('projects')(ctx) || S.projectsPage(ctx));
const examProg = ctx => (ctx.group ? ctx.group.programme : 'ase');
on('GET', '/exam', { title: 'Exam finale' }, ctx => toTeacher('exam')(ctx) || (hasExam(examProg(ctx)) ? S.examPage(ctx) : S.noExamPage(ctx)));
on('GET', '/progress', { title: 'My progress' }, ctx => toTeacher('progress')(ctx) || S.progressPage(ctx));
on('GET', /^\/study\/(\d{1,2})$/, { title: 'Study page' }, (ctx, n) => {
  if (ctx.role === 'visitor') return { redirect: '/study' };
  if (!ctx.group) return { redirect: '/teacher/access' };
  const prog = programme(ctx.group.programme);
  if (!prog.modules.some(m => m.n === Number(n))) return { status: 404, title: 'Not found', body: P.notFound() };
  return S.modulePage(ctx, Number(n));
});
// A student saves the answers to an open quiz, and may change them until it
// closes (decision of 9 December 2026).
on('POST', '/class/quiz', { roles: STU }, ctx => {
  const choices = Object.fromEntries(Object.entries(ctx.form).filter(([k]) => /^q\d+$/.test(k)).map(([k, v]) => [Number(k.slice(1)), str(v, 4)]));
  const lessonId = Number(one(ctx.form.lesson)), kind = str(ctx.form.kind, 10);
  const n = Q.saveQuizAnswers(ctx.user, lessonId, kind, choices);
  // The written task, if the session has one (decision of 10 December 2026).
  const w = kind === 'after' && ctx.form.written !== undefined ? Q.saveWritten(ctx.user, lessonId, str(ctx.form.written, Q.WRITTEN_MAX)) : null;
  return { redirect: '/class', flash: n == null ? 'This quiz is closed.' : n || w ? 'Your answers are saved. You can change them until the quiz closes.' : 'Choose an answer first.' };
});
on('POST', '/class/rate', { roles: STU }, ctx => {
  const ok = M.saveLessonRating(ctx.user, Number(one(ctx.form.lesson)), one(ctx.form.rating),
    arr(ctx.form.helped).filter(h => S.HELPED.includes(h)), arr(ctx.form.blocked).filter(b => S.BLOCKED.includes(b)), str(ctx.form.comment, 1000));
  return { redirect: '/class', flash: ok ? 'Thank you. Your rating is recorded.' : 'Choose a rating from 1 to 5.' };
});
on('POST', '/survey', { roles: STU }, ctx => {
  const ok = M.saveSurvey(ctx.user, Number(one(ctx.form.survey)), Object.fromEntries(Object.entries(ctx.form).map(([k, v]) => [k, one(v)])));
  return { redirect: '/class', flash: ok ? 'Thank you. Your survey answers are recorded.' : 'The survey is closed.' };
});
on('POST', /^\/study\/(\d{1,2})\/practice$/, { roles: STU }, (ctx, n) => {
  const ex = str(ctx.form.exercise, 40);
  M.savePractice(ctx.user.id, ctx.group.programme, Number(n), ex, str(ctx.form.answer, 4000));
  return { redirect: `/study/${Number(n)}#${encodeURIComponent(ex)}` };
});
on('POST', /^\/study\/(\d{1,2})\/rate$/, { roles: STU }, (ctx, n) => {
  const ok = M.saveModuleRating(ctx.user, Number(n), one(ctx.form.clarity));
  return { redirect: `/study/${Number(n)}`, flash: ok ? 'Thank you.' : 'Choose a rating from 1 to 5.' };
});
on('POST', '/api/tutor', { roles: STU }, async ctx => {
  const q = str(ctx.form.question, 1500);
  if (!q) return { status: 400, json: { error: 'Write a question first.' } };
  if (!aiAvailable()) return { status: 503, json: { error: 'The tutor is not connected yet. Ask your teacher through the Contact us page.' } };
  if (overBudget()) return { status: 503, json: { error: 'The tutor is paused for now. Ask your teacher through the Contact us page.' } };
  const day = new Date().toISOString().slice(0, 10);
  const used = (get('SELECT count FROM tutor_usage WHERE user_id = ? AND day = ?', ctx.user.id, day) || { count: 0 }).count;
  if (used >= 20) return { status: 429, json: { error: 'You have asked 20 questions today. You can ask again tomorrow.', left: 0 } };
  run('INSERT INTO tutor_usage(user_id, day, count) VALUES(?, ?, 1) ON CONFLICT(user_id, day) DO UPDATE SET count = count + 1', ctx.user.id, day);
  const left = 19 - used;
  try {
    // Only the question text goes to the AI service: no name and no address.
    const a = await askTutor(q, ctx.group.programme, ctx.user.id);
    if (a.passed) {
      // A question asked while the teacher views as a student is not passed on.
      if (!ctx.viewing) run('INSERT INTO tutor_passed(programme, question, at) VALUES(?, ?, ?)', ctx.group.programme, q, now());
      log('tutor', 'passed a question outside the rules to the teacher');
      return { json: { passed: true, text: 'The rules do not answer this question, so @tutor has passed it to your teacher without your name. The answer will appear on the Study alone page.', left } };
    }
    log('tutor', 'answered a question from the rules');
    return { json: { answer: a.answer, source: a.source, left } };
  } catch {
    return { status: 502, json: { error: 'The tutor could not answer just now. Try again in a minute.', left } };
  }
});
// ---------- the helper ----------
// Students and the demo login only (decision of 31 October 2026). The demo
// login is shared, so its limit is counted per visitor address as well.
on('POST', '/api/helper', { roles: STU }, async ctx => {
  const turns = cleanTurns(ctx.form.turns);
  if (!turns.length) return { status: 400, json: { error: 'Write a question first.' } };
  if (!aiAvailable()) return { status: 503, json: { error: 'The Teaching Assistant is not connected yet. Ask your teacher through the Contact us page.' } };
  if (overBudget()) return { status: 503, json: { error: 'The Teaching Assistant is paused for now. Ask your teacher through the Contact us page.' } };
  const who = ctx.role === 'demo' ? `demo:${ctx.ip}` : `user:${ctx.user.id}`;
  const day = new Date().toISOString().slice(0, 10);
  const used = (get('SELECT count FROM helper_usage WHERE who = ? AND day = ?', who, day) || { count: 0 }).count;
  if (used >= HELPER_DAILY) return { status: 429, json: { error: `You have asked ${HELPER_DAILY} questions today. You can ask again tomorrow.`, left: 0 } };
  run('INSERT INTO helper_usage(who, day, count) VALUES(?, ?, 1) ON CONFLICT(who, day) DO UPDATE SET count = count + 1', who, day);
  try {
    // Only the conversation text goes to the AI service: no name and no address.
    // With it go today's date and the schedule of the student's group, by group
    // code only (decision of 1 November 2026).
    const a = await askHelper(ctx.group.programme, turns, scheduleContext(ctx.group), ctx.user.id);
    return { json: { text: a.text, left: HELPER_DAILY - used - 1 } };
  } catch (e) {
    console.error(`Helper failed: ${e.message}`);
    return { status: 502, json: { error: 'The Teaching Assistant could not answer just now. Try again in a minute.', left: HELPER_DAILY - used - 1 } };
  }
});

on('POST', '/projects/submit', { roles: STU }, async ctx => {
  const kinds = M.projectKinds(ctx.group.programme);
  const kind = kinds.includes(str(ctx.form.kind)) ? str(ctx.form.kind) : kinds[0];
  if (!kind) return { redirect: '/projects' };
  const back = `/projects?kind=${kind}`;
  // Nothing is saved or checked once the teacher has closed the submissions
  // (decision of 30 December 2026). The page itself says that they are closed.
  if (M.submissionsClosed(ctx.user.id, ctx.group.id, kind)) return { redirect: back };
  const ref = parseRepo(str(ctx.form.repo, 300));
  if (!ref) return { redirect: `${back}&e=${encodeURIComponent('Use the address of a GitHub repository, such as https://github.com/name/project.')}` };
  // The address of the deployed application, where the program asks for one.
  const app = str(ctx.form.app, 300);
  // The Tribunal at HIT is not accepted without it (owner, 27 December 2026).
  const spec = programme(ctx.group.programme).projects.find(p => p.kind === kind);
  if ((app || spec.addressRequired) && !/^https:\/\/[^\s"<>]+$/.test(app)) return { redirect: `${back}&e=${encodeURIComponent('The address of the application must start with https://.')}` };
  run(`INSERT INTO projects(user_id, kind, repo, submitted_at, app_url) VALUES(?, ?, ?, ?, ?)
       ON CONFLICT(user_id, kind) DO UPDATE SET repo = excluded.repo, app_url = COALESCE(excluded.app_url, projects.app_url)`, ctx.user.id, kind, ref.url, now(), app || null);
  const pr = get('SELECT * FROM projects WHERE user_id = ? AND kind = ?', ctx.user.id, kind);
  const last = get('SELECT at FROM checks WHERE project_id = ? ORDER BY at DESC LIMIT 1', pr.id);
  if (last && Date.now() - Date.parse(last.at) < 60e3) return { redirect: back, flash: 'The last check ran less than a minute ago. Wait a minute and run it again.' };
  const c = await checkRepository(ref.url, { ...programme(ctx.group.programme).projectCheck, timeZone: zoneOfProgramme(ctx.group.programme) });
  if (c.error) return { redirect: `${back}&e=${encodeURIComponent(c.error)}` };
  const n = st => c.results.filter(r => r.state === st).length;
  run('INSERT INTO checks(project_id, at, results, passed, warnings, failed, feedback) VALUES(?, ?, ?, ?, ?, ?, ?)', pr.id, now(), JSON.stringify(c.results), n('ok'), n('warn'), n('bad'), c.feedback);
  log('reviewer', `checked ${kind === 'own' ? 'an individual project' : 'a tribunal'}: ${n('bad')} failed, ${n('warn')} warning`);
  return { redirect: back, flash: `@reviewer finished the check: ${n('ok')} passed, ${n('warn')} warning, ${n('bad')} failed.` };
});

// ---------- the teacher side ----------
// Every route here requires the teacher role. The demo login is a student and
// is refused (decision of 31 October 2026).
const back = (ctx, p, flash) => ({ redirect: `${p}${ctx.group ? `?group=${ctx.group.id}` : ''}`, flash });
on('GET', '/teacher/class', { roles: TEACHER, title: 'Test your understanding' }, ctx => T.tClass(ctx));
on('GET', '/teacher/study', { roles: TEACHER, title: 'Study alone' }, ctx => T.tStudy(ctx));
on('GET', '/teacher/projects', { roles: TEACHER, title: 'Submit projects' }, ctx => T.tProjects(ctx));
on('GET', '/teacher/exam', { roles: TEACHER, title: 'Exam finale' }, ctx => (hasExam(examProg(ctx)) ? T.tExam(ctx) : S.noExamPage(ctx)));
on('GET', '/teacher/progress', { roles: TEACHER, title: 'Class progress' }, ctx => T.tProgress(ctx));
on('GET', '/teacher/satisfaction', { roles: TEACHER, title: 'Satisfaction' }, ctx => T.tSatisfaction(ctx));
// The onboarding questionnaire (decision of 9 December 2026): students answer
// it once; the teacher sees it read-only, with each student's answers.
// It is open only during the first 15% of the group's classes (decision of
// 14 December 2026).
on('GET', '/onboarding', { roles: STU, title: 'Getting to know you' }, ctx => (O.hasAnswered(ctx.user) ? { redirect: '/program', flash: 'You have already answered the questionnaire. Thank you.' } : !O.isOpen(ctx.user) ? { redirect: '/program' } : S.onboardingPage(ctx)));
on('POST', '/onboarding', { roles: STU }, ctx => {
  if (O.hasAnswered(ctx.user) || !O.isOpen(ctx.user)) return { redirect: '/program' };
  const r = O.save(ctx.user, ctx.form);
  if (r.error) return { title: 'Getting to know you', body: S.onboardingPage(ctx, r.answers, r.error) };
  return { redirect: '/program', flash: 'Thank you. Your answers are recorded.' };
});
on('GET', '/teacher/onboarding', { roles: TEACHER, title: 'Onboarding questionnaire' }, ctx => T.tOnboarding(ctx));
// The written tasks of the tests after the sessions; only the teacher marks
// them (decision of 10 December 2026).
on('GET', '/teacher/written', { roles: TEACHER, title: 'Written tasks' }, ctx => T.tWritten(ctx));
on('POST', '/teacher/written/mark', { roles: TEACHER }, ctx => {
  Q.markWritten(Number(one(ctx.form.lesson)), Number(one(ctx.form.user)), str(ctx.form.mark, 4));
  return back(ctx, '/teacher/written');
});
on('GET', '/teacher/access', { roles: TEACHER, title: 'Groups and access' }, ctx => T.tAccess(ctx));
// Personal OpenRouter keys for students (owner, 23 December 2026). Creating and
// sending each have a page of their own that shows the exact list first; the form
// carries that list, so nothing is done for a student the teacher did not see.
const ids = ctx => arr(ctx.form.student).map(Number).filter(Number.isInteger).slice(0, 500);
// A long job goes on after the page has answered; a short one shows its result.
async function keyJob(ctx, p, tell) {
  const r = await Promise.race([p, new Promise(done => { setTimeout(() => done(null), 8000).unref(); })]);
  return back(ctx, '/teacher/keys', !r ? 'The job is running. Reload this page to follow it.' : `${tell(r) || ''}${r.error ? ` ${r.error}` : ''}`.trim());
}
const addresses = l => (l.length ? ` Failed: ${l.join(', ')}.` : '');
on('GET', '/teacher/keys', { roles: TEACHER, title: 'API keys' }, ctx => keysPage(ctx));
on('POST', '/teacher/keys/confirm', { roles: TEACHER, title: 'API keys' }, ctx => {
  if (!K.givesKeys(ctx.group)) return back(ctx, '/teacher/keys');
  const what = str(ctx.form.what, 10) === 'send' ? 'send' : 'create';
  const rows = what === 'send' ? K.mailable(ctx.group) : K.eligible(ctx.group, ids(ctx));
  return rows.length ? confirmPage(ctx, what, rows) : back(ctx, '/teacher/keys', what === 'send' ? 'No email is waiting.' : 'Choose at least 1 student without a key.');
});
on('POST', '/teacher/keys/create', { roles: TEACHER }, ctx => (K.givesKeys(ctx.group) ? keyJob(ctx, K.createFor(ctx.group, ids(ctx)), r => (r.created == null ? '' : `Keys created: ${r.created}.${r.unclear ? ` Unclear: ${r.unclear}.` : ''}`)) : back(ctx, '/teacher/keys')));
on('POST', '/teacher/keys/send', { roles: TEACHER }, ctx => (K.givesKeys(ctx.group) ? keyJob(ctx, K.sendTo(ctx.group, ids(ctx)), r => (r.sent == null ? '' : `Emails sent: ${r.sent}.${addresses(r.failed)}`)) : back(ctx, '/teacher/keys')));
on('POST', '/teacher/keys/test', { roles: TEACHER }, ctx => keyJob(ctx, K.createTest(ctx.user.email), r => (r.sent == null ? '' : r.sent ? `The test key is on its way to ${ctx.user.email}.` : 'The test key was created, but its email failed.')));
on('POST', '/teacher/keys/usage', { roles: TEACHER }, ctx => keyJob(ctx, K.refreshUsage(), r => (r.error ? '' : 'The spending is up to date.')));
on('POST', '/teacher/keys/disable', { roles: TEACHER }, ctx => {
  const id = Number(one(ctx.form.id)) || null;
  if (!id && (str(ctx.form.all) !== '1' || !K.givesKeys(ctx.group))) return back(ctx, '/teacher/keys');
  return keyJob(ctx, K.disable(ctx.group, id), r => (r.done == null ? '' : `Keys disabled: ${r.done}.${addresses(r.failed)}`));
});
on('POST', '/teacher/keys/clear', { roles: TEACHER }, ctx => keyJob(ctx, K.clearUnclear(Number(one(ctx.form.id))), r => (r.error ? '' : r.lost ? 'The lost key is disabled. The student can get a new one.' : 'No key had been created. The student can get one.')));
on('GET', '/teacher/agents', { roles: TEACHER, title: 'Agents' }, ctx => T.tAgents(ctx));
on('GET', /^\/teacher\/student\/(\d+)$/, { roles: TEACHER, title: 'Student' }, (ctx, id) => A.teacherStudentPage(ctx, Number(id)));
on('GET', '/teacher/export.csv', { roles: TEACHER }, ctx => {
  if (!ctx.group) return { redirect: '/teacher/access' };
  return { text: T.exportCsv(ctx), type: 'text/csv; charset=utf-8', headers: { 'content-disposition': `attachment; filename="saw-engagement-${ctx.group.code.replace(/[^\w-]/g, '')}.csv"` } };
});

on('POST', '/teacher/class/act', { roles: TEACHER }, ctx => {
  const g = ctx.group, f = ctx.form;
  if (!g) return { redirect: '/teacher/access' };
  const lessonOf = id => get('SELECT * FROM lessons WHERE id = ? AND group_id = ?', Number(one(id)), g.id);
  const a = str(f.action, 20), w = words(g.programme);
  let flash;
  if (a === 'add-lesson') {
    const number = Number(one(f.number));
    // The teacher picks 1 module, and may add a second one for the same lesson.
    const known = n => programme(g.programme).modules.some(m => m.n === n);
    const mods = [Number(one(f.module)), Number(one(f.module2))].filter((n, i, a) => known(n) && a.indexOf(n) === i);
    const zoom = str(f.zoom, 300);
    if (!(number >= 1 && number <= 99) || !known(Number(one(f.module)))) flash = `Give a ${w.one} number and a module.`;
    else if (get('SELECT 1 FROM lessons WHERE group_id = ? AND number = ?', g.id, number)) flash = `${w.One} ${number} already exists in this group.`;
    else if (zoom && !/^https:\/\/[^\s"<>]+$/.test(zoom)) flash = 'The Zoom link must start with https://.';
    else { M.addLesson(g.id, number, mods, T.fromLocalInput(str(f.starts, 20)), zoom || null); flash = `${w.One} ${number} is added.`; }
  } else if (a === 'add-item') {
    // The teacher may add a question to a quiz that has not closed yet.
    const l = lessonOf(f.lesson);
    const kind = str(f.kind, 10);
    const opts = ['a', 'b', 'c', 'd'].map(k => [k, str(f[`opt_${k}`], 200)]).filter(o => o[1]);
    const q = str(f.question, 400);
    const correct = opts.some(o => o[0] === str(f.correct)) ? str(f.correct) : null;
    if (!l || !Q.KINDS.includes(kind) || !q || opts.length < 2 || !correct) flash = 'Write a question, at least 2 options and the correct answer.';
    else if (Q.quizState(l, kind) === 'closed') flash = 'This quiz has closed.';
    else {
      const seq = (get('SELECT MAX(seq) AS s FROM items WHERE lesson_id = ?', l.id).s || 0) + 1;
      run('INSERT INTO items(lesson_id, seq, label, question, options, correct, kind) VALUES(?, ?, ?, ?, ?, ?, ?)', l.id, seq, 'Added question', q, JSON.stringify(opts), correct, kind);
      flash = `The question is added to the quiz ${kind} ${w.one} ${l.number}.`;
    }
  }
  return back(ctx, '/teacher/class', flash);
});
on('POST', '/teacher/study/answer', { roles: TEACHER }, ctx => {
  const q = get('SELECT * FROM tutor_passed WHERE id = ?', Number(one(ctx.form.id)));
  if (!q) return back(ctx, '/teacher/study');
  if (str(ctx.form.do) === 'ignore') { run('UPDATE tutor_passed SET handled = 1 WHERE id = ?', q.id); return back(ctx, '/teacher/study', 'The question is set aside.'); }
  const answer = str(ctx.form.answer, 2000);
  if (!answer) return back(ctx, '/teacher/study', 'Write an answer first.');
  run('UPDATE tutor_passed SET answer = ?, handled = 1 WHERE id = ?', answer, q.id);
  if (one(ctx.form.rule) === '1') {
    const key = `tutor_answers:${q.programme}`;
    setSetting(key, `${setting(key, '')}Q: ${q.question}\nA: ${answer}\n\n`.slice(-20000));
    log('tutor', 'will use a new answer from the teacher');
  }
  return back(ctx, '/teacher/study', 'Your answer is published on the Study alone page.');
});
on('POST', '/teacher/exam/settings', { roles: TEACHER }, ctx => {
  for (const k of ['exam_date', 'exam_length', 'exam_where', 'exam_weightA', 'exam_weightB', 'weight_live', 'weight_own', 'weight_tribunal', 'weight_exam']) {
    if (k in ctx.form) setSetting(k, str(ctx.form[k], 80));
  }
  return back(ctx, '/teacher/exam', 'Settings saved. Students see them on the exam page.');
});
on('POST', '/teacher/satisfaction/survey', { roles: TEACHER }, ctx => {
  const g = ctx.group;
  if (!g) return { redirect: '/teacher/access' };
  if (str(ctx.form.action) === 'open') {
    const labels = ['First survey', 'Mid-course survey', 'End-of-course survey'];
    const label = labels.includes(str(ctx.form.label)) ? str(ctx.form.label) : labels[0];
    if (!M.openSurvey(g.id)) { run("INSERT INTO surveys(group_id, label, state, opened_at) VALUES(?, ?, 'open', ?)", g.id, label, now()); log('analyst', `opened the ${label.toLowerCase()} for ${M.groupLabel(g)}`); }
    return back(ctx, '/teacher/satisfaction', 'The survey is open. Students see it on the Test your understanding page.');
  }
  run("UPDATE surveys SET state = 'closed' WHERE id = ? AND group_id = ?", Number(one(ctx.form.survey)), g.id);
  return back(ctx, '/teacher/satisfaction', 'The survey is closed.');
});
on('POST', '/teacher/satisfaction/themes', { roles: TEACHER }, async ctx => {
  const g = ctx.group;
  const s = M.satisfaction(g.id);
  if (s.comments.length < M.MIN_GROUP || !aiAvailable()) return back(ctx, '/teacher/satisfaction');
  if (overBudget()) return back(ctx, '/teacher/satisfaction', 'The AI services are stopped, so the comments cannot be grouped. You can allow more on the Agents page.');
  try {
    // The comments carry no names, and the AI service receives only their text.
    const themes = await groupThemes(s.comments.map(c => c.text));
    setSetting(`themes:${g.id}`, JSON.stringify({ at: now(), n: s.comments.length, themes }));
    log('analyst', `grouped ${s.comments.length} comments into ${themes.length} themes`);
    return back(ctx, '/teacher/satisfaction', 'The comments are grouped into themes.');
  } catch {
    return back(ctx, '/teacher/satisfaction', 'The comments could not be grouped just now. Try again in a minute.');
  }
});

// Names given by the teacher are kept on the list. They fill a user's empty
// names, and a name the user wrote on My account always stays
// (decision of 31 October 2026).
function permitTo(groupId, email, first = '', last = '') {
  run(`INSERT INTO permitted(email, group_id, added_at, first_name, last_name) VALUES(?, ?, ?, ?, ?)
       ON CONFLICT(email) DO UPDATE SET group_id = excluded.group_id,
         first_name = COALESCE(excluded.first_name, permitted.first_name), last_name = COALESCE(excluded.last_name, permitted.last_name)`,
  email, groupId, now(), first || null, lastInitial(last));
  run("UPDATE users SET group_id = ? WHERE email = ? AND role = 'student'", groupId, email);
  run('UPDATE refused SET handled = 1 WHERE email = ?', email);
}
on('POST', '/teacher/access/permit', { roles: TEACHER }, ctx => {
  const institution = str(ctx.form.institution, 120), code = str(ctx.form.code, 40);
  const prog = str(ctx.form.programme, 20) || 'ase';
  try { programme(prog); } catch { return back(ctx, '/teacher/access', 'Choose a program.'); }
  // Only the names, email, group and institution of each row are used; nothing else is stored.
  const rows = [...readPermitList(one(ctx.form.emails)).map(email => ({ email })), ...readPermitCsv(one(ctx.form.csv))]
    .filter(r => r.email !== 'demo' && !config.teacherEmails.includes(r.email));
  if (!rows.length) return back(ctx, '/teacher/access', 'No email addresses were found.');
  // A group or institution in the file overrides the one in the form.
  const groupFor = (inst, c) => {
    run('INSERT OR IGNORE INTO groups(institution, code, programme, created_at) VALUES(?, ?, ?, ?)', inst, c, prog, now());
    return get('SELECT * FROM groups WHERE institution = ? AND code = ? AND programme = ?', inst, c, prog);
  };
  let first = null, added = 0, missing = 0;
  for (const r of rows) {
    const inst = r.institution || institution, c = r.group || code;
    if (!inst || !c) { missing++; continue; }
    const g = groupFor(inst, c);
    if (g.is_demo) continue;
    first = first || g;
    permitTo(g.id, r.email, r.first, r.last);
    added++;
  }
  const msg = [added ? `${added} address${added > 1 ? 'es are' : ' is'} on the list.` : '', missing ? `${missing} address${missing > 1 ? 'es have' : ' has'} no institution or group. Write them in the form and add again.` : ''].filter(Boolean).join(' ');
  return { redirect: `/teacher/access?group=${first ? first.id : ''}`, flash: msg };
});
// The teacher marks that the students were told their data will be deleted;
// the site deletes it 7 days later (decision of 20 November 2026).
// A registration link for a group whose addresses the teacher does not have
// (decision of 9 December 2026). The group is made if it does not exist yet.
on('POST', '/teacher/access/join-link', { roles: TEACHER }, ctx => {
  const institution = str(ctx.form.institution, 120), code = str(ctx.form.code, 40), word = str(ctx.form.word, 40).toLowerCase();
  const prog = str(ctx.form.programme, 20) || 'ase';
  if (!programme(prog)) return back(ctx, '/teacher/access', 'Choose a program.');
  if (!institution || !code) return back(ctx, '/teacher/access', 'Write the institution and the group.');
  run('INSERT OR IGNORE INTO groups(institution, code, programme, created_at) VALUES(?, ?, ?, ?)', institution, code, prog, now());
  const g = get('SELECT * FROM groups WHERE institution = ? AND code = ? AND programme = ?', institution, code, prog);
  const err = J.addLink(g.id, word);
  // A program with a schedule of its own, such as Plaksha's, gives the new group its sessions.
  importSchedule(prog);
  return { redirect: `/teacher/access?group=${g.id}`, flash: err || `The registration link ${config.baseUrl}/join/${word} is ready. Send it to the students of this group.` };
});
on('POST', '/teacher/access/request', { roles: TEACHER }, async ctx => {
  const confirm = str(ctx.form.do) === 'confirm';
  const r = await J.decide(Number(one(ctx.form.id)), confirm);
  if (!r) return back(ctx, '/teacher/access', 'This request was already decided.');
  if (r.error) return back(ctx, '/teacher/access', r.error);
  return back(ctx, '/teacher/access', confirm ? `${r.request.email} is on the list of group ${r.group.code}.${r.emailed ? ' The student got an email to sign in.' : ' No email was sent, because the site cannot send email yet. Tell the student to sign in.'}` : `The request of ${r.request.email} is declined.`);
});
on('POST', '/teacher/access/notice', { roles: TEACHER }, ctx => {
  const g = ctx.group;
  if (!g) return { redirect: '/teacher/access' };
  const a = str(ctx.form.action, 20);
  const ok = a === 'cancel' ? cancelNotice(g.id) : markNoticeSent(g.id);
  return back(ctx, '/teacher/access', ok ? (a === 'cancel' ? 'The deletion is stopped. The data stays.' : 'The notice is marked sent. The data will be deleted in 7 days.') : 'Nothing was changed.');
});
on('POST', '/teacher/access/remove', { roles: TEACHER }, ctx => {
  const email = normEmail(str(ctx.form.email, 200));
  run('DELETE FROM permitted WHERE email = ? AND group_id IN (SELECT id FROM groups WHERE is_demo = 0)', email);
  run("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email = ? AND role = 'student')", email);
  return back(ctx, '/teacher/access', `${email} is removed from the list and can no longer sign in.`);
});
on('POST', '/teacher/access/refused', { roles: TEACHER }, ctx => {
  const email = normEmail(str(ctx.form.email, 200));
  if (str(ctx.form.action) === 'add') {
    const g = M.groupById(Number(one(ctx.form.to)));
    if (g && !g.is_demo && isEmail(email)) { permitTo(g.id, email); return { redirect: `/teacher/access?group=${g.id}`, flash: `${email} is on the list of ${M.groupLabel(g)}.` }; }
  }
  run('UPDATE refused SET handled = 1 WHERE email = ?', email);
  return back(ctx, '/teacher/access', `${email} is set aside.`);
});
on('POST', '/teacher/access/demo-reset', { roles: TEACHER }, () => {
  resetDemo();
  log('steward', 'reset the demo group on the teacher’s request');
  return { redirect: '/teacher/access', flash: 'The demo group is reset.' };
});
// The teacher alone starts and stops the paid AI services (decision of 31 October 2026).
on('POST', '/teacher/ai', { roles: TEACHER }, ctx => {
  if (str(ctx.form.action) === 'stop') { stopAi(); return { redirect: '/teacher/agents', flash: 'The Teaching Assistant and @tutor are stopped.' }; }
  const dollars = Math.round(Number(one(ctx.form.amount)));
  if (!(dollars >= 1 && dollars <= 500)) return { redirect: '/teacher/agents', flash: 'Give an amount from $1 to $500.' };
  allowMore(dollars);
  return { redirect: '/teacher/agents', flash: `The Teaching Assistant and @tutor are running again, with another $${dollars} allowed.` };
});
on('POST', '/teacher/ai/seen', { roles: TEACHER }, () => { dismissAlerts(); return { redirect: '/teacher/agents' }; });
// ---------- course files (decision of 9 December 2026) ----------
const groupList = v => [...new Set([].concat(v || []).join(',').split(',').map(Number).filter(n => n > 0 && M.groupById(n)))];
on('GET', '/teacher/files', { roles: TEACHER, title: 'Files' }, ctx => T.tFiles(ctx));
// The benchmark of AI models for the Teaching Assistant (decision of 9 December 2026).
on('GET', '/teacher/models', { roles: TEACHER, title: 'AI models' }, () => MP.tModels());
on('GET', '/teacher/models/history', { roles: TEACHER, title: 'Benchmark history' }, () => MP.tModelsHistory());
on('GET', '/teacher/models/history/([0-9TZ-]+)', { roles: TEACHER, title: 'Benchmark' }, (ctx, id) => MP.tModelsRun(id));
on('GET', '/teacher/models/how', { roles: TEACHER, title: 'How the theagentic.work universal benchmark works' }, () => MP.tModelsHow());
// A model changes only after a benchmark: the teacher decides on the run
// awaiting a decision, choosing for each use among the models that answered
// every question of it, or keeping the model in use (decisions of 10 December 2026).
on('POST', '/teacher/models/decide', { roles: TEACHER }, ctx => {
  const run = runAwaitingDecision();
  if (!run || run.id !== str(ctx.form.run, 40)) return { redirect: '/teacher/models' };
  const changes = [];
  if (one(ctx.form.action) === 'apply') {
    const allowed = completeModels(run).map(s => s.model);
    for (const u of USES) {
      const to = str(ctx.form[`model_${u.key}`], 120), from = modelFor(u.key);
      if (to !== from && allowed.includes(to)) { setModel(u.key, to); changes.push({ use: u.key, from, to }); }
    }
  }
  recordDecision(run.id, { action: changes.length ? 'apply' : 'keep', changes });
  return { redirect: '/teacher/models' };
});
on('POST', '/teacher/models/bench', { roles: TEACHER }, ctx => {
  const models = [].concat(ctx.form.models || []).map(String);
  const other = str(ctx.form.other, 120);
  const r = startBench(other ? [...models, other] : models, str(ctx.form.budget, 10));
  return { redirect: '/teacher/models', ...(r.error ? { flash: r.error } : {}) };
});
on('POST', '/teacher/files/upload', { roles: TEACHER, raw: true }, async ctx => {
  const q = ctx.query;
  const r = await F.saveUpload(ctx.req, { name: q.name, description: q.description, groups: groupList(q.groups), type: ctx.req.headers['content-type'], filename: q.filename });
  return { status: r.ok ? 200 : 400, json: r.ok ? { ok: true, id: r.id } : { error: r.error } };
});
// The Files page asks for descriptions still being written (decision of 10 December 2026).
on('GET', '/teacher/files/drafts', { roles: TEACHER }, () => ({ json: F.drafts().map(f => ({ id: f.id, state: f.state, description: f.description || '' })) }));
on('POST', '/teacher/files/publish', { roles: TEACHER }, ctx => {
  const which = one(ctx.form.publish);
  F.publish(which === 'all' ? F.drafts().map(f => f.id) : [Number(which)], ctx.form);
  return { redirect: '/teacher/files' };
});
on('POST', '/teacher/files/link', { roles: TEACHER }, ctx => {
  const r = F.addLink({ name: ctx.form.name, description: ctx.form.description, url: ctx.form.url, groups: groupList(ctx.form.groups) });
  return { redirect: '/teacher/files', flash: r.ok ? 'The link is added. The students of the chosen groups see it on My program.' : r.error };
});
on('POST', '/teacher/files/delete', { roles: TEACHER }, ctx => ({ redirect: '/teacher/files', flash: F.removeFile(Number(one(ctx.form.id))) ? 'The file is deleted.' : 'This file was already deleted.' }));
on('GET', '/files/(\\d+)', { roles: ['student', 'demo', 'teacher'] }, (ctx, id) => {
  const f = ctx.role === 'teacher' ? F.fileById(Number(id)) : F.openForStudent(ctx.user, Number(id));
  if (!f) return null;
  if (f.kind === 'link') return { redirect: f.url };
  return { file: { path: F.storedPath(f), name: F.downloadName(f), type: f.type, size: f.size } };
});
on('POST', '/teacher/access/notspam', { roles: TEACHER }, ctx => {
  const m = get('SELECT * FROM messages WHERE id = ? AND spam = 1', Number(one(ctx.form.id)));
  if (!m) return back(ctx, '/teacher/access', 'This message is no longer in the spam list.');
  run('UPDATE messages SET spam = 0 WHERE id = ?', m.id);
  emailToTeacher(m);
  return back(ctx, '/teacher/access', 'The message is emailed to you.');
});
on('POST', '/teacher/access/message', { roles: TEACHER }, ctx => {
  run('UPDATE messages SET handled = 1 WHERE id = ?', Number(one(ctx.form.id)));
  return back(ctx, '/teacher/access', 'The message is marked as handled.');
});

// ---------- viewing as a student ----------
// The teacher picks a group, or the teacher view again. Only the teacher may
// switch; the choice lives in a cookie that counts only with a teacher session.
const VIEW_NOTE = 'You are viewing as a student: nothing is saved.';
function backPath(req) {
  try { const u = new URL(String(req.headers.referer || '')); if (sameOrigin(req)) return u.pathname + u.search; } catch {}
  return '/program';
}
on('POST', '/view', {}, ctx => {
  if (!ctx.teacherUser) return { status: 403, title: 'Not open to you', body: P.forbidden('This page is open only to the teacher.') };
  const g = M.groupById(Number(one(ctx.form.group)));
  if (!g) return { redirect: '/teacher/progress', cookies: [cookie(VIEW, '', 0)] };
  return { redirect: '/program', cookies: [cookie(VIEW, String(g.id), 7 * 86400)] };
});

// ---------- the request handler ----------
const VIEW = 'saw_view';
function contextFor(req, url, form, cookies) {
  let user = sessionUser(cookies[COOKIE]);
  if (user && user.role === 'sample') user = null;
  // A student whose address was removed from the list loses access at once.
  if (user && user.role === 'student') {
    const perm = get('SELECT group_id FROM permitted WHERE email = ?', user.email);
    if (!perm) { endSession(cookies[COOKIE]); user = null; }
    else if (perm.group_id !== user.group_id) { run('UPDATE users SET group_id = ? WHERE id = ?', perm.group_id, user.id); user.group_id = perm.group_id; }
  }
  let role = !user ? 'visitor' : user.role === 'teacher' ? 'teacher' : user.role === 'demo' ? 'demo' : 'student';
  const query = Object.fromEntries(url.searchParams);
  let group = null;
  if (role === 'student' || role === 'demo') group = M.groupById(user.group_id);
  if (role === 'teacher') {
    const gid = Number(query.group || one(form.group));
    group = (gid && M.groupById(gid)) || M.groupsAll().find(g => !g.is_demo) || M.groupsAll()[0] || null;
  }
  // The teacher may view the student side as a new student of any group would
  // see it (decision of 15 December 2026). The view applies outside /teacher;
  // the teacher pages and the switch itself always open as the teacher.
  let viewing = null;
  const teacherUser = role === 'teacher' ? user : null;
  if (role === 'teacher' && cookies[VIEW] && !url.pathname.startsWith('/teacher') && url.pathname !== '/view') {
    viewing = M.groupById(Number(cookies[VIEW])) || null;
    // The view carries no address: the teacher's own must never show on a
      // student page (owner, 16 December 2026).
      if (viewing) { role = 'student'; group = viewing; user = { ...user, role: 'student', group_id: viewing.id, email: '' }; }
  }
  return {
    req, method: req.method, path: url.pathname, query, form, cookies, user, role, group, viewing, teacherUser,
    groupQuery: role === 'teacher' && group ? `?group=${group.id}` : '',
    ip: clientIp(req), db: { get, all }, flash: cookies.saw_flash || '',
  };
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { ...SECURITY, ...(secureCookies() ? { 'strict-transport-security': 'max-age=31536000' } : {}), ...headers });
  res.end(body);
}

export async function handle(req, res) {
  const started = Date.now();
  let url;
  try { url = new URL(req.url, 'http://local'); } catch { return send(res, 400, 'Bad request'); }
  const p = url.pathname;

  // The site moved to theagentic.work on 28 November 2026. Its former address
  // and the www form send every visit to the same page there, so old links
  // and bookmarks keep working.
  const asked = String(req.headers['x-forwarded-host'] || req.headers.host || '').toLowerCase().split(':')[0];
  if (MOVED_FROM.includes(asked)) {
    res.writeHead(301, { location: config.baseUrl + p + url.search, 'cache-control': 'max-age=86400' });
    return res.end();
  }

  if (req.method === 'GET' || req.method === 'HEAD') {
    const a = serveAsset(p, url.search, req.headers['if-none-match']);
    if (a) return send(res, a.status, req.method === 'HEAD' ? '' : a.body, a.headers);
  }

  // A HEAD request is answered like a visit to the same page; Node leaves out
  // the content. Link checkers and network gateways, such as the one on the
  // campus Wi-Fi, ask this way (29 November 2026).
  const method = req.method === 'HEAD' ? 'GET' : req.method;
  const route = routes.find(r => r.method === method && r.re.test(p));
  const cookies = parseCookies(req.headers.cookie);
  let form = {};
  try {
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return send(res, 403, 'This form must be sent from the site itself.', { 'content-type': 'text/plain; charset=utf-8' });
      // An upload streams its body to disk in its route (server/files.js).
      const text = route && route.opts.raw ? '' : await readBody(req);
      form = String(req.headers['content-type'] || '').includes('application/json') ? (JSON.parse(text || '{}') || {}) : parseForm(text);
    }
    const ctx = contextFor(req, url, form, cookies);
    // Dates on the page follow the time zone of the program in view (tz.js).
    useZone(zoneOfProgramme(ctx.group ? ctx.group.programme : null));
    let out;
    // Viewing as a student saves nothing, except a question to the tutor or the
    // Teaching Assistant (decision of 15 December 2026).
    const viewBlocked = ctx.viewing && method === 'POST' && !['/api/tutor', '/api/helper', '/auth/signout'].includes(p);
    if (viewBlocked) out = route && route.opts.roles && !route.opts.title && String(req.headers['content-type'] || '').includes('json')
      ? { status: 403, json: { error: VIEW_NOTE } }
      : { redirect: backPath(req), flash: VIEW_NOTE };
    else if (!route) out = { status: 404, title: 'Not found', body: P.notFound() };
    else if (route.opts.roles && !route.opts.roles.includes(ctx.role)) {
      if (ctx.role === 'visitor' && method === 'GET' && !route.opts.title) out = { status: 401, json: { error: 'Sign in first.' } };
      else if (ctx.role === 'visitor') out = { redirect: '/signin' };
      else out = { status: 403, title: 'Not open to you', body: P.forbidden(ctx.role === 'demo' ? 'The demo login is a sample student. It sees only the student side of the site.' : 'This page is open only to the teacher.') };
    } else {
      const m = p.match(route.re);
      out = await route.fn(ctx, ...m.slice(1));
    }
    if (out == null) out = { status: 404, title: 'Not found', body: P.notFound() };
    if (typeof out === 'string') out = { body: out, title: route.opts.title };

    const headers = {};
    const setCookies = [...(out.cookies || [])];
    if (ctx.flash && (out.body != null)) setCookies.push(cookie('saw_flash', '', 0));
    if (out.flash) setCookies.push(cookie('saw_flash', out.flash, 60));
    if (setCookies.length) headers['set-cookie'] = setCookies;
    let status = out.status || 200;
    if (out.redirect) { status = 303; headers.location = out.redirect; send(res, status, '', headers); }
    else if (out.json) { headers['content-type'] = 'application/json; charset=utf-8'; headers['cache-control'] = 'no-store'; send(res, status, JSON.stringify(out.json), headers); }
    else if (out.file) {
      // A course file, as a download (decision of 9 December 2026).
      const f = out.file;
      headers['content-type'] = f.type || 'application/octet-stream';
      headers['content-length'] = String(f.size);
      headers['content-disposition'] = `attachment; filename="${f.name.replace(/[^\x20-\x7e]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`;
      headers['cache-control'] = 'private, no-store';
      res.writeHead(200, { ...SECURITY, ...headers });
      if (req.method === 'HEAD') res.end(); else fs.createReadStream(f.path).on('error', () => res.destroy()).pipe(res);
    }
    else if (out.text != null) { headers['content-type'] = out.type || 'text/plain; charset=utf-8'; Object.assign(headers, out.headers || {}); send(res, status, out.text, headers); }
    else {
      if (ctx.role === 'demo' && req.method === 'GET') run('INSERT INTO demo_visits(path, at) VALUES(?, ?)', p, now());
      headers['content-type'] = 'text/html; charset=utf-8';
      headers['cache-control'] = 'no-store';
      // Until a student answers the onboarding questionnaire, every page starts
      // with a card that asks for it (decision of 9 December 2026), while the
      // questionnaire is open (decision of 14 December 2026).
      if ((ctx.role === 'student' || ctx.role === 'demo') && status === 200 && !p.startsWith('/onboarding') && !O.hasAnswered(ctx.user) && O.isOpen(ctx.user)) out.body = S.onboardingCard() + out.body;
      send(res, status, layout(ctx, out.title || 'The Agentic Work', out.body, ctx.flash && !out.flash ? ctx.flash : ''), headers);
    }
    if (process.env.SAW_LOG !== '0') console.log(`${req.method} ${p} ${status} ${Date.now() - started}ms`);
  } catch (e) {
    console.error(`${req.method} ${p} failed: ${e.stack || e.message}`);
    if (!res.headersSent) send(res, e.status || 500, e.status === 413 ? 'The request is too large.' : 'Something went wrong on the server. Please try again.', { 'content-type': 'text/plain; charset=utf-8' });
  }
}
