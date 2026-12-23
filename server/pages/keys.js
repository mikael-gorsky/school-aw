// The teacher's page for the students' OpenRouter keys (owner, 23 December 2026).
// It never receives a key: server/studentkeys.js gives it no such column.
import { esc, stat, head, fmtDate } from '../html.js';
import * as M from '../model.js';
import * as K from '../studentkeys.js';
import { mailConfigured } from '../mail.js';

const nameOf = r => [r.first_name, r.last_name].filter(Boolean).join(' ') || r.address;
const usd = v => `$${Number(v).toFixed(2)}`;
const hidden = ctx => `<input type="hidden" name="group" value="${ctx.group.id}">`;
const small = 'style="min-height:38px;font-size:14px"';

function keyState(r) {
  if (!r.state) return stat('none', 'no key');
  if (r.disabled_at) return stat('bad', 'disabled');
  return { created: stat('ok', `created, ${usd(r.limit_usd)}`), creating: stat('warn', 'being created'), failed: stat('none', 'not created'), unclear: stat('warn', 'unclear') }[r.state];
}
const mailState = r => (r.state !== 'created' ? '–' : { sent: stat('ok', 'sent'), sending: stat('warn', 'being sent'), failed: stat('bad', 'failed') }[r.mail] || stat('none', 'not sent'));
const post = (ctx, to, id, label, ask) => `<form method="post" action="/teacher/keys/${to}" class="inline" data-confirm="${esc(ask)}">${hidden(ctx)}<input type="hidden" name="id" value="${id}"><button class="linkbtn mono" style="font-size:12.5px">${label}</button></form>`;
function action(ctx, r) {
  if (r.state === 'unclear') return post(ctx, 'clear', r.id, 'clear', 'Look for this key on OpenRouter and disable it there? After that a new key can be created.');
  if (r.state === 'created' && !r.disabled_at) return post(ctx, 'disable', r.id, 'disable', `Disable the key of ${r.email}? It stops working.`);
  return '';
}

export function keysPage(ctx) {
  const top = head('keys --students', 'API keys', 'Each student gets 1 personal OpenRouter key with a limit of $5 in total, in an email of their own. The keys are stored encrypted and are never shown here.');
  const groups = M.groupsAll().filter(K.givesKeys);
  if (!K.givesKeys(ctx.group)) ctx.group = groups[0] || null;
  const g = ctx.group;
  const pick = groups.length < 2 ? '' : `<div class="row" style="margin-bottom:20px">${groups.map(x => `<a class="btn ${g && x.id === g.id ? 'pri' : 'sec'}" ${small} href="/teacher/keys?group=${x.id}">${esc(M.groupLabel(x))}</a>`).join('')}</div>`;
  if (!g) return `<div class="wrap page">${top}<p>No group gets keys.</p></div>`;
  const warn = [
    K.keysReady() ? '' : 'OPENROUTER_MANAGEMENT_KEY is not set in the Secrets panel, so no key can be created.',
    mailConfigured() ? '' : 'The site cannot send email.',
    K.jobRunning() ? `The site is ${K.jobRunning()}. Reload this page to follow it.` : '',
  ].filter(Boolean).map(t => `<p class="alert">${esc(t)}</p>`).join('');
  const t = K.testKey();
  const test = `<div class="card section"><p class="ch">test key</p><p style="margin:0 0 12px">Before the first group, send yourself 1 key with a limit of $${K.TEST_LIMIT}. It goes to ${esc(ctx.user.email)}.</p>${t ? `<p class="row" style="margin:0 0 12px">${keyState(t)} ${mailState(t)} ${action(ctx, t)}</p>${t.note ? `<p class="small">${esc(t.note)}</p>` : ''}` : ''}<form method="post" action="/teacher/keys/test" data-confirm="Create 1 real test key with a limit of $${K.TEST_LIMIT} and email it to ${esc(ctx.user.email)}?">${hidden(ctx)}<button class="btn sec" ${small}>Create a test key</button></form></div>`;
  const rows = K.overview(g);
  const live = rows.filter(r => r.state === 'created' && !r.disabled_at);
  const waiting = K.mailable(g), failed = rows.filter(r => r.mail === 'failed');
  const spent = rows.reduce((n, r) => n + (r.usage || 0), 0);
  const read = rows.map(r => r.usage_at).filter(Boolean).sort().pop();
  // The checkboxes belong to the form under the table through form="mk",
  // because a table row has forms of its own.
  const body = rows.map(r => `<tr><td>${!r.state || r.state === 'failed' ? `<input type="checkbox" name="student" value="${r.user_id}" form="mk"${r.asked_at ? ' checked' : ''} aria-label="${esc(`Choose ${nameOf(r)}`)}">` : ''}</td><td><span style="font-weight:600">${esc(nameOf(r))}</span><span class="mono small" style="display:block">${esc(r.email || r.address)}</span>${r.asked_at ? `<span class="small" style="display:block">asked for a key, ${esc(fmtDate(r.asked_at))}</span>` : ''}</td><td>${keyState(r)}${r.note ? `<span class="small" style="display:block">${esc(r.note)}</span>` : ''}</td><td>${mailState(r)}</td><td class="m">${r.usage == null ? '–' : usd(r.usage)}</td><td>${action(ctx, r)}</td></tr>`).join('');
  return `<div class="wrap page">${top}${pick}${warn}${test}
   <div class="card section" style="padding:0"><div class="row" style="justify-content:space-between;padding:16px 20px;border-bottom:1px solid var(--line)"><h2 class="h3" style="margin:0">${esc(M.groupLabel(g))}</h2><span class="mono small">${live.length} active keys · spent ${usd(spent)}${read ? `, read ${esc(fmtDate(read))}` : ''}</span></div>
   <div class="scroll"><table class="tbl" style="min-width:680px"><thead><tr><th></th><th>student</th><th>key</th><th>email</th><th>spent</th><th></th></tr></thead><tbody>${body || '<tr><td colspan="6" class="muted">No student has asked for a key yet.</td></tr>'}</tbody></table></div>
   <div class="row" style="padding:16px 20px"><form id="mk" method="post" action="/teacher/keys/confirm" class="inline">${hidden(ctx)}<input type="hidden" name="what" value="create"><button class="btn pri" ${small}${K.tested() ? '' : ' disabled'}>Create keys for the chosen students</button></form>
   ${waiting.length ? `<form method="post" action="/teacher/keys/confirm" class="inline">${hidden(ctx)}<input type="hidden" name="what" value="send"><button class="btn pri" ${small}>Review ${waiting.length} email${waiting.length === 1 ? '' : 's'}</button></form>` : ''}
   <form method="post" action="/teacher/keys/usage" class="inline">${hidden(ctx)}<button class="btn sec" ${small}>Update the spending</button></form>
   ${live.length ? `<form method="post" action="/teacher/keys/disable" class="inline" data-confirm="Disable all ${live.length} active keys of this group? They stop working.">${hidden(ctx)}<input type="hidden" name="all" value="1"><button class="btn sec" ${small}>Disable all keys</button></form>` : ''}</div>
   ${K.tested() ? '' : '<p class="small" style="padding:0 20px 16px;margin:0">Keys for students open after a test key has been emailed to you.</p>'}</div>
   ${failed.length ? `<div class="card section warnb"><p class="ch" style="color:var(--warn)">emails that failed</p><p class="mono small" style="margin:0">${failed.map(r => esc(r.email)).join('<br>')}</p><p class="note">Review the emails to send the same keys again. No new key is created.</p></div>` : ''}</div>`;
}

// The last look before anything is created or sent.
export function confirmPage(ctx, what, rows) {
  const n = rows.length, create = what === 'create';
  const list = `<div class="card section"><p class="ch">${n} address${n === 1 ? '' : 'es'}</p><p class="mono small" style="margin:0">${rows.map(r => esc(create ? r.address : r.email)).join('<br>')}</p></div>`;
  const lead = create ? `The site will create ${n} key${n === 1 ? '' : 's'} with a limit of $${K.LIMIT} each, $${n * K.LIMIT} in total. No email is sent yet.` : `The site will send ${n} separate email${n === 1 ? '' : 's'}, 1 to each address, each with that student's own key.`;
  const text = create ? '' : `<div class="card section"><p class="ch">the email, from info@theagentic.work</p><p style="margin:0 0 10px;font-weight:700">${esc(K.SUBJECT)}</p><p style="margin:0;white-space:pre-line">${esc(K.emailText('[the student\'s own key]'))}</p></div>`;
  return `<div class="wrap page">${head('keys --confirm', create ? 'Create the keys?' : 'Send the emails?', lead)}${text}${list}
   <form method="post" action="/teacher/keys/${create ? 'create' : 'send'}" class="row section">${hidden(ctx)}${rows.map(r => `<input type="hidden" name="student" value="${r.user_id}">`).join('')}<button class="btn pri">${create ? `Create ${n} key${n === 1 ? '' : 's'}, $${n * K.LIMIT} in total` : `Send ${n} email${n === 1 ? '' : 's'}`}</button><a class="btn sec" href="/teacher/keys?group=${ctx.group.id}">Cancel</a></form></div>`;
}
