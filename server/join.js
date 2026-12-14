// Registration by request (decision of 9 December 2026). Some institutions,
// such as Plaksha University, do not give the teacher their students'
// addresses. The teacher then sends a registration link for the group. Since
// 13 December 2026 a student writes a first name and an email address on it
// and types the code the site emails to that address, which proves the
// address is theirs; that files the request. Only the teacher confirms a
// request, which puts the address on the group's list; agents never add a
// person to a group.
import { all, get, run, now, log, lastInitial, setting } from './db.js';
import { config } from './config.js';
import { programme } from './content.js';
import { sendMail } from './mail.js';
import { SPAM_TEXT, SIGNATURE } from './codes.js';
import { openForGroup } from './onboarding.js';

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
    `Your registration waits for your teacher, Mikael Gorsky. When he has confirmed it, you get an email at ${email}, and then you sign in at ${config.baseUrl}/signin with a code sent to this address.`,
    ...SPAM_TEXT,
  ];
}

// The emails to students are conversational and name the theagentic.work
// website (owner's rule of 13 December 2026).
const hello = r => `Hello${r.first_name ? ` ${r.first_name}` : ''},`;
function waitingEmail(g, r) {
  return [hello(r), '',
    `Thank you for registering on the theagentic.work website for ${programTitle(g)} at ${g.institution}, with the address ${r.email}.`, '',
    'Your registration now waits for your teacher, Mikael Gorsky, to confirm it. He checks new registrations regularly, so this usually does not take long. As soon as he has confirmed it, you get another email from us.', '',
    `After that, you sign in at ${config.baseUrl}/signin: type your email address, and the website sends you a code, just like the one you used today.`, '',
    'A tip, so that you do not miss that email: if this email reached your Junk Email or Spam folder, please mark it "Not junk" in Outlook, or "Report not spam" in Gmail. You can also add info@theagentic.work to your safe senders: in Outlook, go to Settings, then Mail, then Junk email, and add it under Safe senders and domains.', '',
    'See you on the website,', SIGNATURE].join('\n');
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
    emailed = await sendMail({ to: email, subject: 'Your registration on the theagentic.work website', text: waitingEmail(g, r) });
    if (emailed) run('UPDATE join_requests SET emailed = 1 WHERE id = ?', r.id);
  }
  if (fresh) await notifyTeacher(g, r);
  return { request: r, group: g, emailed };
}

// Each new request is announced to the teacher by email (owner's decision of
// 14 December 2026). The address is the setting join_notify_email, kept in the
// database and not in the code, since the repository is public.
async function notifyTeacher(g, r) {
  const to = setting('join_notify_email');
  if (!to) return false;
  const waiting = get("SELECT COUNT(*) AS n FROM join_requests WHERE group_id = ? AND state = 'waiting'", g.id).n;
  return sendMail({ to, subject: `Registration request: ${r.first_name || r.email} (${g.institution})`, text: [
    `${r.first_name || 'A student'} asked to register for ${g.institution} · group ${g.code}, with the address ${r.email}.`, '',
    `Requests of this group waiting for you: ${waiting}.`, '',
    `Confirm or decline on Groups and access: ${config.baseUrl}/teacher/access`].join('\n') });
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
  const emailed = await sendMail({ to: r.email, subject: 'You can now sign in to the theagentic.work website', text: [
    hello(r), '',
    `Good news: your teacher, Mikael Gorsky, has confirmed your registration for ${programTitle(g)} at ${g.institution}.`, '',
    `You can sign in now at ${config.baseUrl}/signin. Type your address, ${r.email}, press "Send me a code", and type the code the website emails you. If your address has a Google account, you can also simply press "Sign in with Google".`, '',
    // Only while the questionnaire is open (decision of 14 December 2026).
    ...(openForGroup(g.id) ? ['The first time you sign in, the website asks you a short set of questions about your background and what you hope to do. Please take a few minutes to answer them: they help your teacher get to know the group.', ''] : []),
    'After that, you will find everything for the course on the website: the study material for each session, the short tests after the sessions, and the Teaching Assistant, which you can ask about the course at any time.', '',
    'See you on the website,', SIGNATURE].join('\n') });
  return { request: r, group: g, emailed };
}
