// The spam filter of Contact us (decision of 9 December 2026). A message from
// a student is never spam. Any other message is spam when a bot filled the
// hidden field, or when it carries a link or advertising words. Spam is kept
// on Groups and access for 30 days and is not emailed; the teacher may mark a
// message "not spam", and it is then emailed.
import { get } from './db.js';

export const SPAM_DAYS = 30;
const ADS = /https?:\/\/|www\.|\bSEO\b|\brank(?:ing|ings|s)?\b|\btraffic\b|search index|search results|backlinks?|\bmarketing\b|\bleads\b|\bclients?\b|\bprice\b|\bpricing\b|\$\s?\d/i;

export function isStudentAddress(email) {
  return !!(get('SELECT 1 FROM permitted WHERE email = ?', email) || get("SELECT 1 FROM users WHERE email = ? AND role IN ('student','teacher')", email));
}

export function isSpam({ email, body, trap, signedIn }) {
  if (signedIn || isStudentAddress(email)) return false;
  if (trap) return true;
  return ADS.test(body || '');
}
