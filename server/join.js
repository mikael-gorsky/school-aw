// Registration by request (decision of 9 December 2026). Some institutions,
// such as Plaksha University, do not give the teacher their students'
// addresses. The teacher then sends a registration link for the group. A
// student who signs in with Google through it files a request, sees on screen
// and gets by email what to do next: send an email from the same address to
// info@theagentic.work with the subject "Registration", their name and their
// group number. Only the teacher confirms a request, which puts the address on
// the group's list; agents never add a person to a group.
import { all, get, run, now, log, lastInitial } from './db.js';
import { config } from './config.js';
import { programme } from './content.js';
import { sendMail, FROM } from './mail.js';

export const CODE_RE = /^[a-z0-9][a-z0-9-]{2,31}$/;
export const linkOf = code => get('SELECT j.code, g.* FROM join_links j JOIN groups g ON g.id = j.group_id WHERE j.code = ? AND g.is_demo = 0', code);
export const linksOf = groupId => all('SELECT * FROM join_links WHERE group_id = ? ORDER BY created_at', groupId);
export const waitingRequests = () => all("SELECT r.*, g.institution, g.code AS group_code FROM join_requests r JOIN groups g ON g.id = r.group_id WHERE r.state = 'waiting' ORDER BY r.at");

export function addLink(groupId, code) {
  if (!CODE_RE.test(code)) return 'The link word may have 3 to 32 small letters, digits and dashes.';
  if (get('SELECT 1 FROM join_links WHERE code = ?', code)) return 'This link word is taken.';
  run('INSERT INTO join_links(code, group_id, created_at) VALUES(?, ?, ?)', code, groupId, now());
  return null;
}

const programTitle = g => (programme(g.programme) || {}).title || 'your program';

// What the student is told, on screen and by email.
export function waitingText(g, email) {
  return [
    `You asked to register at The Agentic Work for ${programTitle(g)} at ${g.institution}, with the address ${email}.`,
    'Your registration will be confirmed when your teacher, Mikael Gorsky, confirms it. To ask for this confirmation, send an email:',
    `- from this same address, ${email},`,
    `- to ${FROM.address},`,
    '- with the subject "Registration",',
    '- and your full name and your group number in the message.',
    `When your teacher has confirmed your registration, you get an email, and then you sign in at ${config.baseUrl}/signin with Google, using this address.`,
  ];
}

// Files a request for an address that is on no list. Returns the request and
// whether the email went out. Asking again does not file a second request.
export async function requestJoin(email, code, profile = {}) {
  const g = linkOf(code);
  if (!g) return null;
  let r = get('SELECT * FROM join_requests WHERE email = ? AND group_id = ?', email, g.id);
  const fresh = !r || r.state === 'declined';
  if (!r) {
    run('INSERT INTO join_requests(email, group_id, first_name, last_name, at) VALUES(?, ?, ?, ?, ?)',
      email, g.id, String(profile.first || '').trim().slice(0, 80) || null, lastInitial(profile.last), now());
    log('registrar', `filed a registration request for ${g.institution} · group ${g.code}, to wait for the teacher`);
  } else if (r.state === 'declined') {
    run("UPDATE join_requests SET state = 'waiting', at = ?, decided_at = NULL, emailed = 0 WHERE id = ?", now(), r.id);
  }
  r = get('SELECT * FROM join_requests WHERE email = ? AND group_id = ?', email, g.id);
  let emailed = Boolean(r.emailed);
  if (fresh || !r.emailed) {
    emailed = await sendMail({ to: email, subject: 'Your registration at The Agentic Work', text: [`Hello${r.first_name ? ` ${r.first_name}` : ''},`, '', ...waitingText(g, email), '', 'The Agentic Work', config.baseUrl].join('\n') });
    if (emailed) run('UPDATE join_requests SET emailed = 1 WHERE id = ?', r.id);
  }
  return { request: r, group: g, emailed };
}

// The teacher's decision on a request.
export async function decide(id, confirm) {
  const r = get("SELECT * FROM join_requests WHERE id = ? AND state = 'waiting'", id);
  if (!r) return null;
  const g = get('SELECT * FROM groups WHERE id = ?', r.group_id);
  if (!confirm) {
    run("UPDATE join_requests SET state = 'declined', decided_at = ? WHERE id = ?", now(), id);
    return { request: r, group: g };
  }
  const listed = get('SELECT * FROM permitted WHERE email = ?', r.email);
  if (listed && listed.group_id !== g.id) return { error: 'This address is already on the list of another group.' };
  if (!listed) run('INSERT INTO permitted(email, group_id, added_at, first_name, last_name) VALUES(?, ?, ?, ?, ?)', r.email, g.id, now(), r.first_name, r.last_name);
  run("UPDATE join_requests SET state = 'confirmed', decided_at = ? WHERE id = ?", now(), id);
  log('registrar', `added a confirmed address to ${g.institution} · group ${g.code} on the teacher's decision`);
  const emailed = await sendMail({ to: r.email, subject: 'Your registration is confirmed', text: [
    `Hello${r.first_name ? ` ${r.first_name}` : ''},`, '',
    `Your teacher has confirmed your registration for ${programTitle(g)} at ${g.institution}.`,
    `Sign in at ${config.baseUrl}/signin with Google, using this address: ${r.email}.`, '',
    'The Agentic Work', config.baseUrl].join('\n') });
  return { request: r, group: g, emailed };
}
