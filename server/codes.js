// Sign-in and registration with a code sent by email (decision of 13 December
// 2026). Plaksha students have Microsoft 365 addresses, not Google accounts,
// so the site emails a 6-digit code that proves the address is theirs.
//
// A code works once, for 10 minutes, and allows 5 tries. Only its keyed hash
// is stored. Each "purpose" is either 'signin' or 'join:<link word>', and a
// code for one purpose never works for another.
import crypto from 'node:crypto';
import { config } from './config.js';
import { get, run, now } from './db.js';
import { sendMail, FROM } from './mail.js';

export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const SIGNATURE = 'Theagentic.work';

const hash = code => crypto.createHmac('sha256', config.sessionSecret).update(`code:${code}`).digest('hex');
const expired = row => row.created_at < new Date(Date.now() - CODE_MINUTES * 60e3).toISOString();

// What to do if the email does not arrive (decision of 13 December 2026).
export const SPAM_TEXT = [
  `If you do not see our email within a few minutes, look in your Junk Email or Spam folder for an email from ${FROM.address}.`,
  `So that our emails reach your inbox, add ${FROM.address} to your safe senders. In Outlook, open the email in Junk Email and choose "Not junk", or go to Settings, then Mail, then Junk email, and add ${FROM.address} under Safe senders and domains. In Gmail, open the email in Spam and choose "Report not spam".`,
];

// Creates a code and emails it. Returns { token, emailed }: the token names
// the code in the next page's address, so that the page knows which address
// it is for without showing it in the link.
export async function sendCode(email, purpose, firstName = null) {
  run('DELETE FROM email_codes WHERE created_at < ?', new Date(Date.now() - 864e5).toISOString());
  run('UPDATE email_codes SET used = 1 WHERE email = ? AND purpose = ? AND used = 0', email, purpose);
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  const token = crypto.randomBytes(16).toString('hex');
  run('INSERT INTO email_codes(token, email, purpose, first_name, code_hash, created_at) VALUES(?, ?, ?, ?, ?, ?)',
    token, email, purpose, firstName, hash(code), now());
  // Emails to students are conversational and name the theagentic.work
  // website (owner's rule of 13 December 2026).
  const name = firstName || get('SELECT first_name FROM users WHERE email = ?', email)?.first_name || get('SELECT first_name FROM permitted WHERE email = ?', email)?.first_name;
  const emailed = await sendMail({ to: email, subject: 'Your code for the theagentic.work website', text: [
    `Hello${name ? ` ${name}` : ''},`, '',
    `Here is your code for the theagentic.work website: ${code}`, '',
    `Type it on the page where you asked for it. The code works for the next ${CODE_MINUTES} minutes, and only once. If it has expired, simply ask for a new one on the same page.`, '',
    'If you did not ask for this code, someone may have typed your address by mistake. You can safely ignore this email: nothing happens without the code.', '',
    'Best wishes,', SIGNATURE].join('\n') });
  return { token, emailed };
}

// The pending code named by a token, while it can still be used.
export function pending(token) {
  if (!/^[0-9a-f]{32}$/.test(String(token || ''))) return null;
  const row = get('SELECT * FROM email_codes WHERE token = ?', token);
  return row && !row.used && !expired(row) && row.tries < CODE_TRIES ? row : null;
}

// Checks a typed code. Returns { email, firstName, purpose } or { error }:
// 'expired' when the code can no longer be used, 'wrong' with the tries left.
export function checkCode(token, typed) {
  const row = pending(token);
  if (!row) return { error: 'expired' };
  const code = String(typed || '').replace(/\D/g, '');
  const a = Buffer.from(hash(code)), b = Buffer.from(row.code_hash);
  if (code.length !== 6 || !crypto.timingSafeEqual(a, b)) {
    run('UPDATE email_codes SET tries = tries + 1 WHERE id = ?', row.id);
    const left = CODE_TRIES - row.tries - 1;
    if (left <= 0) run('UPDATE email_codes SET used = 1 WHERE id = ?', row.id);
    return { error: left > 0 ? 'wrong' : 'expired', left };
  }
  run('UPDATE email_codes SET used = 1 WHERE id = ?', row.id);
  return { email: row.email, firstName: row.first_name, purpose: row.purpose };
}
