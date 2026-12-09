// Sessions, Google sign-in, the demo login and registration against the list of
// permitted addresses (decisions of 31 October 2026).
import crypto from 'node:crypto';
import { config, googleConfigured } from './config.js';
import { get, run, now, log, lastInitial } from './db.js';

const SESSION_DAYS = 30;
export const COOKIE = 'saw_session';

export function normEmail(e) {
  return String(e || '').trim().toLowerCase();
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const exp = new Date(Date.now() + SESSION_DAYS * 864e5).toISOString();
  run('INSERT INTO sessions(token, user_id, created_at, expires_at) VALUES(?, ?, ?, ?)', token, userId, now(), exp);
  return token;
}

export function sessionUser(token) {
  if (!token) return null;
  const row = get(`SELECT u.*, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`, token);
  if (!row) return null;
  if (row.expires_at < now()) { run('DELETE FROM sessions WHERE token = ?', token); return null; }
  run('UPDATE users SET last_seen = ? WHERE id = ?', now(), row.id);
  return row;
}

export function endSession(token) {
  if (token) run('DELETE FROM sessions WHERE token = ?', token);
}

function groupLabel(g) {
  return g ? `${g.institution} · group ${g.code}` : '';
}

// Decides whether an address may enter, and as whom.
// Returns { user, isNew } or { refused: true }.
export function admit(rawEmail) {
  const email = normEmail(rawEmail);
  if (!email || !email.includes('@')) return { refused: true };

  if (config.teacherEmails.includes(email)) {
    let user = get('SELECT * FROM users WHERE email = ?', email);
    if (!user) {
      run("INSERT INTO users(email, role, registered_at) VALUES(?, 'teacher', ?)", email, now());
      user = get('SELECT * FROM users WHERE email = ?', email);
    } else if (user.role !== 'teacher') {
      run("UPDATE users SET role = 'teacher' WHERE id = ?", user.id);
      user = get('SELECT * FROM users WHERE id = ?', user.id);
    }
    return { user, isNew: false };
  }

  // A student enters only while the address is on the list. The group comes
  // from the list, so the student never enters an institution or group.
  const perm = get('SELECT * FROM permitted WHERE email = ?', email);
  const existing = get('SELECT * FROM users WHERE email = ?', email);
  if (existing && (existing.role === 'demo' || existing.role === 'sample')) return { refused: true };
  if (!perm) {
    const token = crypto.randomBytes(16).toString('hex');
    run('INSERT INTO refused(email, at, token) VALUES(?, ?, ?)', email, now(), token);
    log('registrar', 'refused a registration from an address that is not on any list');
    return { refused: true, token };
  }
  const group = get('SELECT * FROM groups WHERE id = ?', perm.group_id);
  if (existing) {
    if (existing.group_id !== perm.group_id) run('UPDATE users SET group_id = ? WHERE id = ?', perm.group_id, existing.id);
    run('UPDATE users SET first_name = COALESCE(first_name, ?), last_name = COALESCE(last_name, ?) WHERE id = ?', perm.first_name, perm.last_name, existing.id);
    return { user: get('SELECT * FROM users WHERE id = ?', existing.id), isNew: false, group };
  }
  // Names from the teacher's list come first; Google fills only what is missing.
  run("INSERT INTO users(email, role, group_id, registered_at, first_name, last_name) VALUES(?, 'student', ?, ?, ?, ?)", email, perm.group_id, now(), perm.first_name, perm.last_name);
  log('registrar', `registered a student of ${groupLabel(group)}`);
  return { user: get('SELECT * FROM users WHERE email = ?', email), isNew: true, group };
}

export function demoLogin(login, password) {
  if (!config.demoPassword) return null;
  const a = Buffer.from(String(password || ''));
  const b = Buffer.from(config.demoPassword);
  const ok = String(login || '').trim().toLowerCase() === 'demo' && a.length === b.length && crypto.timingSafeEqual(a, b);
  if (!ok) return null;
  return get("SELECT * FROM users WHERE role = 'demo' AND email = 'demo'") || null;
}

// Google sign-in, OpenID Connect authorization code flow.
export function googleStart(intent) {
  if (!googleConfigured()) return null;
  const state = crypto.randomBytes(24).toString('base64url');
  // A registration link carries its word through Google as "join:<word>"
  // (decision of 9 December 2026).
  const kept = intent === 'register' ? 'register' : /^join:[a-z0-9][a-z0-9-]{2,31}$/.test(String(intent || '')) ? intent : 'signin';
  run('INSERT INTO oauth_states(state, intent, created_at) VALUES(?, ?, ?)', state, kept, now());
  const p = new URLSearchParams({
    client_id: config.google.clientId,
    redirect_uri: `${config.baseUrl}/auth/google/callback`,
    response_type: 'code',
    // "profile" gives the name and photo shown on My account (decision of 31 October 2026).
    scope: 'openid email profile',
    state,
    prompt: 'select_account',
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

export async function googleFinish(query) {
  const row = get('SELECT * FROM oauth_states WHERE state = ?', String(query.state || ''));
  run("DELETE FROM oauth_states WHERE state = ? OR created_at < ?", String(query.state || ''), new Date(Date.now() - 6e5).toISOString());
  if (!row || row.created_at < new Date(Date.now() - 6e5).toISOString()) throw new Error('The sign-in request expired. Please try again.');
  if (!query.code) throw new Error('Google did not return a sign-in code.');
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code: String(query.code),
      client_id: config.google.clientId,
      client_secret: config.google.clientSecret,
      redirect_uri: `${config.baseUrl}/auth/google/callback`,
      grant_type: 'authorization_code',
    }),
  });
  if (!res.ok) throw new Error('Google refused the sign-in code.');
  const tok = await res.json();
  // The ID token comes straight from Google's token endpoint over TLS, so its
  // claims can be read without verifying the signature (OpenID Connect 3.1.3.7).
  const payload = JSON.parse(Buffer.from(String(tok.id_token).split('.')[1], 'base64url').toString());
  const issOk = payload.iss === 'https://accounts.google.com' || payload.iss === 'accounts.google.com';
  if (!issOk || payload.aud !== config.google.clientId || !payload.email || payload.email_verified === false) {
    throw new Error('Google did not confirm the email address.');
  }
  return {
    email: normEmail(payload.email), intent: row.intent,
    profile: { first: payload.given_name || '', last: payload.family_name || '', picture: payload.picture || '' },
  };
}

// Names from Google fill only empty fields, so a name the user corrected on
// My account stays. Of the last name only the first letter is kept, and only
// the teacher's photo is copied from Google, at every sign-in, because Google's
// photo addresses can change (decision of 20 November 2026).
export async function applyProfile(userId, profile) {
  if (!profile) return;
  const clip = v => String(v || '').trim().slice(0, 80) || null;
  run('UPDATE users SET first_name = COALESCE(first_name, ?), last_name = COALESCE(last_name, ?) WHERE id = ?', clip(profile.first), lastInitial(profile.last), userId);
  if (get('SELECT role FROM users WHERE id = ?', userId)?.role !== 'teacher') return;
  const photo = await fetchPhoto(profile.picture);
  if (photo) {
    run(`INSERT INTO user_photos(user_id, type, data, updated_at) VALUES(?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET type = excluded.type, data = excluded.data, updated_at = excluded.updated_at`, userId, photo.type, photo.data, now());
  }
}

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
async function fetchPhoto(url) {
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !u.hostname.endsWith('.googleusercontent.com')) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
    const type = String(res.headers.get('content-type') || '').split(';')[0].trim();
    if (!res.ok || !PHOTO_TYPES.includes(type)) return null;
    const data = new Uint8Array(await res.arrayBuffer());
    return data.length && data.length <= 300e3 ? { type, data } : null;
  } catch {
    return null;
  }
}

// The header shows the first name and the letter of the last name, such as
// "Noa K." (decision of 20 November 2026).
export const displayName = u => (u ? [u.first_name, u.last_name].filter(Boolean).join(' ') || (u.role === 'demo' ? 'demo' : u.email.split('@')[0]) : '');

// A student whose Google address was refused names the address on the list.
// If that address is on a group's list and nobody has registered with it yet,
// its place on the list moves to the Google address, at once, as the owner
// decided on 17 November 2026. The one-time token proves that the answer comes
// from the person who just signed in with that Google address, within 30
// minutes. Returns { email } or { error } with a code for the page.
export const CLAIM_MINUTES = 30;
export function claimListed(token, rawListed) {
  const row = /^[0-9a-f]{32}$/.test(String(token || '')) &&
    get('SELECT * FROM refused WHERE token = ? AND handled = 0 AND at >= ?', token, new Date(Date.now() - CLAIM_MINUTES * 60e3).toISOString());
  if (!row) return { error: 'expired' };
  const listed = normEmail(rawListed);
  if (!listed || listed === row.email || config.teacherEmails.includes(listed)) return { error: 'unknown' };
  const perm = get('SELECT p.* FROM permitted p JOIN groups g ON g.id = p.group_id WHERE p.email = ? AND g.is_demo = 0', listed);
  if (!perm) return { error: 'unknown' };
  if (get('SELECT 1 FROM users WHERE email = ?', listed)) return { error: 'taken' };
  if (get('SELECT 1 FROM permitted WHERE email = ?', row.email)) return { email: row.email };
  run('UPDATE permitted SET email = ? WHERE email = ?', row.email, listed);
  run('UPDATE refused SET handled = 1, token = NULL WHERE email = ?', row.email);
  run('UPDATE refused SET claimed = ? WHERE id = ?', listed, row.id);
  log('registrar', 'moved a place on a group list to the Google address of the student who named it');
  return { email: row.email };
}
