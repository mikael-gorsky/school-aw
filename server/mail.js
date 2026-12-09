// Email from the site, sent through the owner's Gmail as "The Agentic Work"
// <info@theagentic.work> (decision of 9 December 2026). Gmail sends from the
// alias because it is set up there under "Send mail as". The account and its
// app password come from the pod's Secrets panel as GMAIL_USER and
// GMAIL_APP_PASSWORD; without them the site sends nothing and says so on
// screen instead. A small SMTP client over TLS keeps the site free of packages.
import tls from 'node:tls';
import crypto from 'node:crypto';
import { config } from './config.js';
import { log } from './db.js';

export const FROM = { name: 'The Agentic Work', address: 'info@theagentic.work' };
export const mailConfigured = () => Boolean(config.gmail.user && config.gmail.password);

// The test suite replaces the transport to see what would be sent.
let transport = smtpSend;
export const sent = [];
export function useTestTransport() { transport = async m => { sent.push(m); }; }

const enc = s => `=?UTF-8?B?${Buffer.from(s).toString('base64')}?=`;
function message({ to, subject, text }) {
  const body = Buffer.from(text.replace(/\r?\n/g, '\r\n')).toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `From: ${enc(FROM.name)} <${FROM.address}>`, `To: <${to}>`, `Reply-To: <${FROM.address}>`,
    `Subject: ${enc(subject)}`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@theagentic.work>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body,
  ].join('\r\n');
}

function smtpSend({ to, subject, text }) {
  return new Promise((resolve, reject) => {
    const sock = tls.connect(465, 'smtp.gmail.com', { servername: 'smtp.gmail.com' });
    sock.setTimeout(20000, () => sock.destroy(new Error('The mail server did not answer in time.')));
    let buf = '';
    const steps = [
      ['220', () => 'EHLO theagentic.work'],
      ['250', () => 'AUTH LOGIN'],
      ['334', () => Buffer.from(config.gmail.user).toString('base64')],
      ['334', () => Buffer.from(config.gmail.password).toString('base64')],
      ['235', () => `MAIL FROM:<${config.gmail.user}>`],
      ['250', () => `RCPT TO:<${to}>`],
      ['250', () => 'DATA'],
      ['354', () => `${message({ to, subject, text }).replace(/^\./gm, '..')}\r\n.`],
      ['250', () => 'QUIT'],
    ];
    let i = 0;
    sock.on('data', d => {
      buf += d.toString();
      // A reply ends with a line whose code is followed by a space.
      const lines = buf.split('\r\n');
      const last = lines.filter(Boolean).pop() || '';
      if (!/^\d{3} /.test(last)) return;
      buf = '';
      if (i >= steps.length) { sock.end(); return resolve(); }
      const [code, next] = steps[i++];
      if (!last.startsWith(code)) { sock.destroy(); return reject(new Error(`The mail server answered: ${last.slice(0, 120)}`)); }
      sock.write(`${next()}\r\n`);
    });
    sock.on('error', reject);
    sock.on('end', () => (i >= steps.length ? resolve() : null));
  });
}

// Sends one email. Returns true when it went out; never throws.
export async function sendMail(m) {
  if (!mailConfigured() && transport === smtpSend) return false;
  try {
    await transport(m);
    return true;
  } catch (e) {
    console.error(`Sending an email failed: ${e.message}`);
    log('steward', 'could not send an email from the site');
    return false;
  }
}
