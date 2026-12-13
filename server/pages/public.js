// School pages: home, the agents, privacy notice, contact, sign-in and registration.
import { esc, I, ag, agS, head, logLines, steps } from '../html.js';
import { asset } from '../assets.js';
import { config, googleConfigured } from '../config.js';
import { groupLabel } from '../model.js';
import { hasExam, programme, words } from '../content.js';
import { CODE_MINUTES, SPAM_TEXT } from '../codes.js';

// @examiner works only in a program with a final exam, and ASE has none
// (decision of 31 October 2026).
// The word for a meeting follows the viewer's program: "session" at Plaksha,
// "class" elsewhere (decision of 13 December 2026).
export const activeAgents = (w = words()) => agentList(w).filter(a => a.id !== 'examiner' || hasExam('ase'));
const W = ctx => words(ctx && ctx.group ? ctx.group.programme : 'ase');
const agentList = w => [
  { id: 'steward', role: 'Coordinator', where: 'Behind every part of the site',
    does: 'Assigns work to the other agents, checks that each task is finished, passes messages from the Contact us page to the teacher and prepares the teacher’s daily brief.',
    never: 'It never changes a grade, a rule or a group list on its own.' },
  { id: 'registrar', role: 'Access', where: 'Registration and sign-in',
    does: 'Checks each registration against the list of permitted addresses that the teacher keeps, and places each student in the right institution and group.',
    never: 'It never adds an address to the list. The teacher does that.' },
  { id: 'proctor', role: `${w.One} quizzes`, where: 'Test your understanding',
    does: `Opens the quiz before each ${w.one} 3 days ahead and the quiz after it when the ${w.one} ends, closes each one 3 days later, records the answers and shows the right answers when a quiz closes.`,
    never: 'It never writes or changes a quiz question. The teacher does that.' },
  { id: 'tutor', role: 'Self-study', where: 'Study alone',
    does: `Guides students through study pages and practice exercises, answers questions about the course rules, the ${w.many} and the site, and suggests what to review.`,
    never: 'It never writes project code for a student and never sees grades.' },
  { id: 'reviewer', role: 'Project checks', where: 'Submit projects',
    does: 'Checks each submitted repository for public access, a context file, a steady history and tests, and explains every failed check.',
    never: 'It never grades. The teacher grades the work itself.' },
  { id: 'examiner', role: 'Final exam', where: 'Exam finale',
    does: 'Tracks each student’s readiness, runs practice exams and the exam session, and marks the closed questions.',
    never: 'It never sets a final mark. The teacher reviews every exam.' },
  { id: 'analyst', role: 'Progress and satisfaction', where: 'My progress and the teacher’s reports',
    does: `Collects ${w.one} ratings and survey answers, shows each student their own progress, shows the teacher the class picture and groups written comments into themes.`,
    never: 'Ratings never affect grades.' },
];

const signed = ctx => ctx.role === 'student' || ctx.role === 'demo';

export function home(ctx) {
  const w = W(ctx);
  const log = [['proctor', `opened the quiz before ${w.one} 8`], ['proctor', `closed the quiz after ${w.one} 7, 29 of 34 took it`], ['tutor', 'answered 12 questions about the last module'], ['reviewer', 'checked 6 repositories and explained 9 failed checks'], ['analyst', 'sent the weekly satisfaction report'], ['steward', 'prepared the teacher’s daily brief']];
  const comp = [
    ['class', 'klass', 'Test your understanding', `A short quiz before each ${w.one} shows what you already know, and a quiz after it shows what you learned and remembered. You take both on your own time.`, 'proctor'],
    ['study', 'study', 'Study alone', 'Each module has a study page and practice exercises, and a tutor answers your questions about the course and the site.', 'tutor'],
    ['projects', 'projects', 'Submit projects', 'You link the public repository of each project. The reviewer checks its structure and history and explains every failed check.', 'reviewer'],
    ['exam', 'exam', 'Exam finale', 'You follow your readiness for the final exam, take practice exams, and then sit the exam itself.', 'examiner'],
  ].filter(c => c[0] !== 'exam' || hasExam('ase'));
  const cta = signed(ctx)
    ? '<a class="btn pri" href="/program">Go to my program</a><a class="btn sec" href="/progress">My progress</a>'
    : ctx.role === 'teacher' ? '<a class="btn pri" href="/teacher/progress">Open class progress</a>'
      : '<a class="btn pri" href="/signin">Sign in</a>';
  return `<section class="hero"><div class="wrap in"><div class="txt">
   <p class="eyebrow"><span class="p">$</span> whoami</p>
   <h1 class="display">The Agentic Work</h1>
   <p class="lede">This is where you work on your course, before and after each ${w.one}. Your teacher teaches every ${w.one} and sets every grade. A team of named agents runs the exercises, checks your projects, answers your questions and shows you your progress.</p>
   <div class="row" style="margin-top:28px">${cta}</div>
   ${ctx.role === 'visitor' ? `<p class="small" style="margin-top:14px">First time here? Sign in with the email address your teacher has. <a href="/class">See how a ${w.one} runs</a>.</p>` : ''}
   </div><div class="term"><div class="top"><i></i><i></i><i></i><span style="margin-left:6px">site.log</span><span class="sample" style="margin-left:auto">example</span></div><div class="body log">${logLines(log)}</div></div>
   </div></section>
   <section class="band deep"><div class="wrap in"><div class="sechead"><h2 class="h2">What you do here</h2><p class="small">${comp.length} sections, each run by one agent under your teacher</p></div>
   <div class="cols" style="--b:240px">${comp.map(c => `<a class="card" href="/${c[0]}" style="display:flex;flex-direction:column;gap:10px;text-decoration:none;color:inherit"><span style="color:var(--accent)">${I[c[1]].replace('width="18" height="18"', 'width="26" height="26"')}</span><h3 class="h3" style="margin:0">${c[2]}</h3><p class="fg2" style="margin:0;font-size:15px">${c[3]}</p><span class="row" style="margin-top:auto;justify-content:space-between">${agS(c[4])}<span class="mono small" style="color:var(--accent)">how it works</span></span></a>`).join('')}</div></div></section>
   <section class="band"><div class="wrap in"><div class="sechead"><h2 class="h2">Your program and your progress</h2></div>
   <div class="cols" style="--b:260px">
   <a class="card" href="/program" style="text-decoration:none;color:inherit"><p class="ch">my program</p><h3 class="h3">You see your whole program</h3><p class="fg2" style="margin:0;font-size:15px">The site knows your institution and group from the address you register with, and it shows the curriculum, the ${w.one} calendar and the rules of your program.</p></a>
   <a class="card" href="/progress" style="text-decoration:none;color:inherit"><p class="ch">my progress</p><h3 class="h3">You see your own progress</h3><p class="fg2" style="margin:0;font-size:15px">Every answer, module, project check and your readiness for the exam, set against the average of your group.</p></a>
   <div class="card"><p class="ch">your ratings</p><h3 class="h3">Rate your ${w.many}</h3><p class="fg2" style="margin:0;font-size:15px">You rate each ${w.one} in a few seconds. Ratings never affect grades.</p></div>
   </div></div></section>
   <section class="band deep"><div class="wrap in"><div class="sechead"><h2 class="h2">The agents</h2><a class="mono" href="/agents" style="min-height:44px;display:inline-flex;align-items:center">what each agent does and never does</a></div>
   <div class="cols" style="--b:220px">${activeAgents(w).map(a => `<a class="card" href="/agents" style="text-decoration:none;color:inherit;padding:16px 18px"><span class="agent">@${a.id}</span><p style="margin:8px 0 2px;font-weight:800">${a.role}</p><p class="small">${a.where}</p></a>`).join('')}</div></div></section>
   <section class="band"><div class="wrap in" style="display:flex;flex-wrap:wrap;gap:36px;align-items:center">
   <img src="${asset('/static/instructor.jpg')}" alt="Mikael Alemu Gorsky" width="220" height="293" style="flex:0 0 220px;max-width:100%;height:auto;border-radius:12px">
   <div style="flex:999 1 420px;min-width:0"><p class="eyebrow"><span class="p">$</span> instructor</p><h2 class="h2" style="font-size:34px">Mikael Alemu Gorsky</h2>
   <p class="fg2" style="margin:0 0 10px;font-size:17px;max-width:62ch">Mikael is an author and instructor of this course. He wrote the textbook on agentic software engineering that the course follows, forthcoming from a major academic publisher.</p>
   <p class="fg2" style="margin:0 0 10px;font-size:17px;max-width:62ch">Mikael builds software with AI agents himself, after 30 years leading consulting, software implementation and book publishing organizations.</p>
   <p class="fg2" style="margin:0;font-size:17px;max-width:62ch">Students are invited to connect with Mikael on LinkedIn at <a href="https://www.linkedin.com/in/mgorsky" target="_blank" rel="noopener">www.linkedin.com/in/mgorsky</a>, subscribe to his newsletter <a href="https://www.linkedin.com/newsletters/the-ai-pravda-6917819849142329344/" target="_blank" rel="noopener">The AI Pravda</a> and join the LinkedIn group <a href="https://www.linkedin.com/groups/16464001/" target="_blank" rel="noopener">Agentic Software Engineering</a>. Selected students will be invited to join a secret society, the Friends of Aliens.</p></div>
   </div></section>
   <section class="band deep"><div class="wrap in" style="display:flex;flex-wrap:wrap;gap:20px 40px;align-items:center;justify-content:space-between">
   <div style="flex:1 1 420px;min-width:0"><p class="eyebrow"><span class="p">$</span> contact</p><h2 class="h2">Contact us</h2><p class="fg2" style="margin:0;font-size:17px">Questions about registration, signing in or your program? Write to us, and your teacher answers by email.</p></div>
   <a class="btn pri" href="/contact">Write to us</a></div></section>`;
}

export function agents(ctx) {
  const w = W(ctx);
  return `<div class="wrap page">${head('ls agents/', 'The agents', 'Your teacher works with a team of 7 named agents. Each agent has one role and works in one part of the site. Each agent also has limits, and this page lists them.', '<span class="chip">7 agents</span><span class="chip">1 teacher</span>')}
   <div class="card warnb" style="margin-bottom:20px;display:flex;flex-wrap:wrap;gap:12px 28px;align-items:flex-start"><div style="flex:1 1 220px"><span class="human">teacher</span><p style="margin:8px 0 0;font-weight:800;font-size:19px">Mikael Gorsky</p></div><p class="fg2" style="flex:999 1 420px;margin:0;font-size:15.5px">Teaches the ${w.many}, writes the exercises and the rules, keeps the list of addresses permitted to register and sets every grade. Each agent reports to him, and every decision about a person waits for his approval.</p></div>
   <div class="cols" style="--b:340px">${activeAgents(w).map(a => `<article class="card" style="display:flex;flex-direction:column;gap:12px"><div class="row" style="justify-content:space-between"><span class="agent" style="font-size:15px">@${a.id}</span><span class="chip">${a.role}</span></div><dl class="kv" style="margin:0"><dt>works in</dt><dd>${a.where}</dd><dt>does</dt><dd>${a.does}</dd><dt>never</dt><dd>${a.never}</dd></dl></article>`).join('')}</div>
   <div class="section"><div class="sechead"><h2 class="h2">A ${w.one} day in the log</h2><span class="sample">example</span></div><div class="card log">
   ${logLines([['proctor', `closed the quiz before the ${w.one}, 31 of 34 students took it`], ['teacher', 'read what the class already knew and started the lecture', true], ['proctor', `opened the quiz after the ${w.one} when it ended`], ['tutor', `answered 7 questions about the module after the ${w.one}`], ['reviewer', `checked 4 repositories pushed after the ${w.one}`], ['analyst', `closed the ${w.one} rating with 28 answers`], ['steward', 'put 2 messages from the Contact us page in the teacher’s brief']])}
   </div></div></div>`;
}

export function privacy(ctx) {
  const w = W(ctx);
  // The owner wants this page very short and generic (30 November 2026).
  return `<div class="wrap page" style="max-width:820px">${head('cat privacy.txt', 'Privacy notice', 'What The Agentic Work keeps about you.')}<div class="stack">
   <div class="card"><p class="fg2" style="margin:0 0 12px">The site keeps only what your course needs: your email address, your work, and your first name with the first letter of your last name. It collects no other personal data. Only you and your teacher see it. It is never sold or shared.</p>
   <p class="fg2" style="margin:0 0 12px">${w.One} ratings and surveys never affect any grade.</p>
   <p class="fg2" style="margin:0 0 12px">Your data is deleted some time after your course ends. You can download it at any time on My account.</p>
   <p class="fg2" style="margin:0">Questions about your data: <a href="/contact">Contact us</a>.</p></div>
   </div></div>`;
}

export function contact(ctx) {
  if (ctx.query.sent) return `<div class="wrap page"><div class="card hl" style="max-width:640px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> contact</p><h1 class="h2">Message sent</h1><p class="fg2" style="margin:0 0 18px">${agS('steward')} has passed your message to Mikael Gorsky. He answers by email.</p><a class="btn sec" href="/">Back to the home page</a></div></div>`;
  const mail = ctx.role === 'student' ? esc(ctx.user.email) : '';
  return `<div class="wrap page"><div class="cols" style="align-items:flex-start;gap:32px;max-width:1080px;margin-inline:auto">
   <form method="post" action="/contact" style="--b:480px;flex:999 1 480px;display:flex;flex-direction:column;gap:18px"><div aria-hidden="true" style="position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden"><input type="text" name="company" tabindex="-1" autocomplete="off"></div>
   <div><p class="eyebrow"><span class="p">$</span> contact</p><h1 class="h1">Contact us</h1><p class="lede">Write to us about registration, signing in or your program. Your teacher answers by email.</p></div>
   ${ctx.query.e ? '<p class="alert">Write your email address and a message, so that the teacher can answer.</p>' : ''}
   <div class="cols" style="--b:220px;gap:16px"><div><label class="f" for="cn">name</label><input class="inp" id="cn" name="name" maxlength="120" placeholder="Your name"></div><div><label class="f" for="ce">email</label><input class="inp" id="ce" name="email" type="email" required maxlength="200" placeholder="Your email address" value="${mail}"></div></div>
   <div><label class="f" for="ct">about</label><select class="inp" id="ct" name="topic"><option>Registration and signing in</option><option>My program</option><option>Something else</option></select></div>
   <div><label class="f" for="cm">message</label><textarea class="inp" id="cm" name="body" rows="5" required maxlength="4000" placeholder="Your message"></textarea></div>
   <div class="row"><button class="btn pri" type="submit">Send message</button><span class="small">Do not send ID numbers or other personal documents.</span></div></form>
   <aside class="card" style="flex:1 1 280px"><p class="ch">what happens next</p>
   ${['@steward passes your message to the teacher.', 'Mikael Gorsky reads it and answers by email.'].map((t, i) => `<div class="row" style="flex-wrap:nowrap;align-items:flex-start;margin-bottom:14px"><span class="chip" style="flex:0 0 auto">${i + 1}</span><p class="fg2" style="margin:0;font-size:15px">${esc(t)}</p></div>`).join('')}
   </aside></div></div>`;
}

function googleButton(intent, label) {
  if (!googleConfigured()) return '<p class="alert">Google sign-in is not set up on this server yet. The teacher needs to add the Google sign-in credentials.</p>';
  // Google refuses sign-in inside the browser of an app such as Gmail or
  // WhatsApp, with its own error page that the site never sees
  // (decision of 17 November 2026).
  return `<a class="btn pri wide" href="/auth/google?intent=${intent}" style="min-height:52px;font-size:17px">${label}</a>
   <p class="small" style="margin-top:12px;font-size:13px">If Google shows an error, open this page in Chrome or Safari, not inside the Gmail or WhatsApp app.</p>`;
}
function devForm(intent) {
  if (!config.devLogin) return '';
  return `<form method="post" action="/auth/dev" class="card dash" style="margin-top:16px;padding:16px"><p class="ch" style="color:var(--warn)">development sign-in</p><input type="hidden" name="intent" value="${intent}"><div class="row" style="flex-wrap:nowrap"><label class="sr" for="dev">address</label><input class="inp" id="dev" name="email" type="email" placeholder="any address"><button class="btn sec" type="submit">Enter</button></div><p class="small" style="margin-top:6px;font-size:13px">Shown only because DEV_LOGIN is set. Never set it in the pod.</p></form>`;
}
const refusedMsg = '<p class="alert">The site did not accept this address, because it is not on your group’s list. Check that it is the address you gave your course organizer. If it is, write to us through the <a href="/contact">Contact us</a> page and say which program and group you are in.</p>';
// After a refused Google sign-in, the student may name the address that is on
// the list. The site then moves that place on the list to the Google address,
// at once (decision of 17 November 2026). The token in the link ties the
// answer to the sign-in that was just refused.
const CLAIM_MSG = {
  unknown: 'This address is not on any group’s list either. Check it and try again.',
  taken: 'Someone has already registered with this address. If it is yours, sign in with it. If not, write to us through the <a href="/contact">Contact us</a> page.',
  limit: 'You have tried several addresses in the last hour. Please wait, or write to us through the <a href="/contact">Contact us</a> page.',
};
function refusedClaim(ctx) {
  const token = String(ctx.query.r || '');
  if (!/^[0-9a-f]{32}$/.test(token)) return refusedMsg;
  return `<div class="card warnb"><p class="ch" style="color:var(--warn)">this address is not on the list</p>
   ${CLAIM_MSG[ctx.query.m] ? `<p class="alert">${CLAIM_MSG[ctx.query.m]}</p>` : ''}
   <p class="fg2" style="margin:0 0 14px">The site did not find the Google address you used on your group’s list. Perhaps your course organizer has another address of yours. Write the address that is on the list, and the site will let you in with this Google account from now on.</p>
   <form method="post" action="/auth/claim"><input type="hidden" name="r" value="${esc(token)}"><label class="f" for="cl">the address on the list</label>
   <div class="row" style="flex-wrap:nowrap"><input class="inp" id="cl" name="email" type="email" required autocomplete="email" placeholder="name@example.com"><button class="btn pri" type="submit">Continue</button></div></form>
   <p class="small" style="margin-top:12px;font-size:13px">If you do not know which address is on the list, write to us through the <a href="/contact">Contact us</a> page.</p></div>`;
}
const errorFor = ctx => ctx.query.e === 'refused' ? refusedClaim(ctx) : null;

// Sign-in with a code sent by email (decision of 13 December 2026), for an
// address that is not a Google account, such as a Plaksha address.
function codeForm(ctx) {
  return `<form method="post" action="/auth/code" style="margin-top:22px;border-top:1px solid var(--line);padding-top:18px"><p class="ch">or sign in with a code</p>
   <p class="fg2" style="margin:0 0 12px;font-size:15px">We send a 6-digit code to the address you registered with.</p>
   <label class="f" for="ce">email address</label><div class="row" style="flex-wrap:nowrap"><input class="inp" id="ce" name="email" type="email" required autocomplete="email" value="${esc(String(ctx.query.a || '').slice(0, 200))}" placeholder="name@example.com"><button class="btn sec" type="submit">Send me a code</button></div></form>`;
}

// The page where the code is typed, for sign-in and for registration.
export function codePage(ctx, { action, token, email, emailed, left, eyebrow, back }) {
  return `<div class="wrap page"><div class="card hl" style="max-width:640px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> ${eyebrow}</p>
   <h1 class="h2">Type the code we sent you</h1>
   ${left ? `<p class="alert">This code is not right. You have ${left} ${left === 1 ? 'try' : 'tries'} left.</p>` : ''}
   ${emailed ? `<p class="fg2" style="margin:0 0 16px">We sent a 6-digit code to ${esc(email)}. It works for ${CODE_MINUTES} minutes.</p>` : '<p class="alert">The site could not send the email with the code. Try again in a few minutes.</p>'}
   <form method="post" action="${action}"><input type="hidden" name="c" value="${esc(token)}"><label class="f" for="cd">code</label>
   <div class="row" style="flex-wrap:nowrap"><input class="inp" id="cd" name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9 ]{6,7}" maxlength="7" required placeholder="123456"><button class="btn pri" type="submit">Continue</button></div></form>
   ${SPAM_TEXT.map(t => `<p class="small" style="margin:14px 0 0;font-size:14px">${esc(t)}</p>`).join('')}
   <p class="small" style="margin:14px 0 0;font-size:14px">Wrong address, or no code? <a href="${back}">Start again</a>.</p></div></div>`;
}

export function signin(ctx) {
  const err = errorFor(ctx) || (ctx.query.e === 'demo' ? '<p class="alert">The demo login or password is wrong.</p>' : ctx.query.e ? `<p class="alert">${esc(ctx.query.e)}</p>` : '');
  return `<div class="wrap page"><div class="cols" style="align-items:flex-start;gap:32px;max-width:1080px;margin-inline:auto">
   <div style="--b:340px"><p class="eyebrow"><span class="p">$</span> sign-in</p><h1 class="h1">Sign in</h1><p class="lede" style="margin-bottom:22px">Sign in with the address you registered with. The site then opens your program.</p>
   <div class="card flat"><p class="ch">first time here?</p><p class="fg2" style="margin:0;font-size:15px">If your teacher has your email address, sign in with it: the site registers you at your first sign-in. If your teacher sent you a registration link, register through that link.</p></div></div>
   <div class="stack" style="--b:380px">${err}
   <div class="card" style="padding:26px">${googleButton('signin', 'Sign in with Google')}
   ${codeForm(ctx)}${devForm('signin')}</div>
   ${config.demoPassword ? `<form method="post" action="/auth/demo" class="card dash" style="padding:22px"><p class="ch">demo login</p><p class="fg2" style="margin:0 0 14px;font-size:15px">For people who have received a demo login. It opens the site as a sample student.</p>
   <div class="cols" style="--b:160px;gap:12px"><div><label class="f" for="dl">login</label><input class="inp" id="dl" name="login" autocomplete="username" placeholder="demo"></div><div><label class="f" for="dp">password</label><input class="inp" id="dp" name="password" type="password" autocomplete="current-password" placeholder="password"></div></div>
   <button type="submit" class="btn out" style="margin-top:14px">sign in to the demo</button></form>` : ''}
   </div></div></div>`;
}

export function register(ctx) {
  if (ctx.query.done && ctx.user && ctx.group) {
    return `<div class="wrap page"><div class="card hl" style="max-width:680px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> register</p><h1 class="h2">You are registered</h1><p class="fg2" style="margin:0 0 16px">${agS('registrar')} found your address on the list your teacher keeps, and placed you in your group.</p>
     <dl class="kv" style="margin:0 0 20px"><dt>address</dt><dd>${esc(ctx.user.email)}</dd><dt>institution</dt><dd>${esc(ctx.group.institution)}</dd><dt>group</dt><dd>${esc(ctx.group.code)}</dd><dt>program</dt><dd>${esc(ctx.programme ? ctx.programme.title : ctx.group.programme)}</dd></dl>
     <p class="small" style="margin:0 0 18px">From now on, sign in with the same address.</p><a class="btn pri" href="/program">Go to my program</a></div></div>`;
  }
  const err = errorFor(ctx) || (ctx.query.e ? `<p class="alert">${esc(ctx.query.e)}</p>` : '');
  return `<div class="wrap page"><div class="cols" style="align-items:flex-start;gap:32px;max-width:1080px;margin-inline:auto">
   <div style="--b:360px"><p class="eyebrow"><span class="p">$</span> register</p><h1 class="h1">Register to use the service</h1><p class="lede" style="margin-bottom:22px">You register once. After that, you sign in with the same address.</p>
   <div class="card warnb"><p class="ch" style="color:var(--warn)">use the right address</p><p class="fg2" style="margin:0 0 10px">Register with the email address you gave your course organizer. If it is a Gmail address, register with Google.</p><p class="fg2" style="margin:0">The site accepts only addresses that your teacher has put on a group list. It reads your institution and group from that list, so you do not enter them yourself.</p></div></div>
   <div class="stack" style="--b:380px">${err}<div class="card" style="padding:26px">${googleButton('register', 'Register with Google')}
   <div style="margin-top:22px;border-top:1px solid var(--line);padding-top:18px"><p class="ch">if your address is not a Google address</p><p class="fg2" style="margin:0;font-size:15px">Open the <a href="/signin">Sign in</a> page and sign in with a code sent to your address. If your teacher sent you a registration link, register through that link.</p></div>${devForm('register')}</div>
   <div class="card flat"><p class="ch">what the site keeps</p><p class="fg2" style="margin:0 0 6px;font-size:15px">Only what your course needs: your email address, your work, and your first name with the first letter of your last name. Ratings never affect grades.</p><a href="/privacy" style="min-height:44px;display:inline-flex;align-items:center">Read the privacy notice</a><p class="small" style="font-size:13px">By registering, you confirm that you have read the privacy notice.</p></div>
   </div></div></div>`;
}

// The page of a registration link (decision of 9 December 2026). After the
// Google sign-in it shows what the student must do next, the same text the
// student gets by email.
export function joinPage(ctx, g, code, r, lines, emailed) {
  const prog = programme(g.programme);
  if (r) {
    const done = r.state === 'confirmed';
    return `<div class="wrap page"><div class="card hl" style="max-width:720px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> register</p>
     <h1 class="h2">${done ? 'Your registration is confirmed' : 'Your registration waits for your teacher'}</h1>
     ${done ? `<p class="fg2" style="margin:0 0 18px">Your teacher has confirmed your registration. Sign in with Google, using ${esc(r.email)}.</p><a class="btn pri" href="/signin">Sign in</a>`
      : `${lines.slice(0, 2).map(t => `<p class="fg2" style="margin:0 0 10px">${esc(t)}</p>`).join('')}
     ${lines.slice(2).map(t => `<p class="small" style="margin:0 0 10px;font-size:14px">${esc(t)}</p>`).join('')}
     <p class="small" style="margin:0">${emailed ? `We have also sent this to ${esc(r.email)}.` : 'Keep this page: the site could not email it to you.'}</p>`}</div></div>`;
  }
  return `<div class="wrap page"><div class="cols" style="align-items:flex-start;gap:32px;max-width:1080px;margin-inline:auto">
   <div style="--b:360px"><p class="eyebrow"><span class="p">$</span> register</p><h1 class="h1">Register for ${esc(prog ? prog.title : 'your program')}</h1><p class="lede" style="margin-bottom:22px">${esc(g.institution)}. Register with your main email address.</p>
   <div class="card warnb"><p class="ch" style="color:var(--warn)">how registration works</p><p class="fg2" style="margin:0 0 10px">1. Write your first name and your email address.</p><p class="fg2" style="margin:0 0 10px">2. Type the 6-digit code we send to that address. This shows that the address is yours.</p><p class="fg2" style="margin:0">3. Your teacher confirms your registration, and you get an email. Then you sign in with a code sent to your address.</p></div></div>
   <div class="stack" style="--b:380px">${ctx.query.e ? `<p class="alert">${esc(ctx.query.e)}</p>` : ''}<form method="post" action="/join/${code}" class="card" style="padding:26px">
   <label class="f" for="jf">first name</label><input class="inp" id="jf" name="first_name" required maxlength="80" autocomplete="given-name" value="${esc(String(ctx.query.f || '').slice(0, 80))}">
   <label class="f" for="je" style="margin-top:14px">email address</label><input class="inp" id="je" name="email" type="email" required autocomplete="email" value="${esc(String(ctx.query.a || '').slice(0, 200))}" placeholder="name@example.com">
   <p class="small" style="margin:8px 0 16px;font-size:13px">Use the address you will sign in with.</p>
   <button class="btn pri wide" type="submit">Register</button></form>${devForm(`join:${code}`)}
   <div class="card flat"><p class="ch">what the site keeps</p><p class="fg2" style="margin:0 0 6px;font-size:15px">Only what your course needs: your email address, your work, and your first name with the first letter of your last name. Ratings never affect grades.</p><a href="/privacy" style="min-height:44px;display:inline-flex;align-items:center">Read the privacy notice</a><p class="small" style="font-size:13px">By registering, you confirm that you have read the privacy notice.</p></div>
   </div></div></div>`;
}

export function notFound() {
  return `<div class="wrap page"><div class="card" style="max-width:640px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> cd</p><h1 class="h2">This page does not exist</h1><p class="fg2" style="margin:0 0 18px">Check the address, or go back to the home page.</p><a class="btn sec" href="/">Home</a></div></div>`;
}
export function forbidden(msg) {
  return `<div class="wrap page"><div class="card" style="max-width:640px;margin:20px auto 0"><p class="eyebrow"><span class="p">$</span> access</p><h1 class="h2">This page is not open to you</h1><p class="fg2" style="margin:0 0 18px">${esc(msg || 'Sign in with an account that has access to this page.')}</p><a class="btn sec" href="/">Home</a></div></div>`;
}

export { groupLabel, steps, ag };
