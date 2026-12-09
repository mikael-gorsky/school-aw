// Email from the site, sent through the owner's Gmail as "The Agentic Work"
// <info@theagentic.work> (decision of 9 December 2026). Gmail sends from the
// alias because it is set up there under "Send mail as". The account and its
// app password come from the pod's Secrets panel as GMAIL_USER and
// GMAIL_APP_PASSWORD; without them the site sends nothing and says so on
// screen instead. A small SMTP client over TLS keeps the site free of packages.
import tls from 'node:tls';
import net from 'node:net';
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
function message({ to, subject, text, replyTo }) {
  const body = Buffer.from(text.replace(/\r?\n/g, '\r\n')).toString('base64').replace(/.{76}/g, '$&\r\n');
  return [
    `From: ${enc(FROM.name)} <${FROM.address}>`, `To: <${to}>`, `Reply-To: <${/^[^\s<>@]+@[^\s<>@]+$/.test(replyTo || '') ? replyTo : FROM.address}>`,
    `Subject: ${enc(subject)}`, `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomBytes(12).toString('hex')}@theagentic.work>`,
    'MIME-Version: 1.0', 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64', '', body,
  ].join('\r\n');
}

// Port 587 with STARTTLS: the pod's network refuses Gmail's port 465.
// Every reply is checked; the password goes only over the encrypted link.
function smtpSend({ to, subject, text, replyTo }) {
  return new Promise((resolve, reject) => {
    let sock = net.connect(587, 'smtp.gmail.com');
    let buf = '', step = 0, done = false;
    const fail = e => { if (!done) { done = true; sock.destroy(); reject(e); } };
    const say = line => sock.write(`${line}\r\n`);
    const steps = [
      ['220', () => say('EHLO theagentic.work')],
      ['250', () => say('STARTTLS')],
      ['220', () => {
        sock.removeAllListeners('data');
        sock = tls.connect({ socket: sock, servername: 'smtp.gmail.com' }, () => say('EHLO theagentic.work'));
        sock.on('data', onData); sock.on('error', fail);
      }],
      ['250', () => say('AUTH LOGIN')],
      ['334', () => say(Buffer.from(config.gmail.user).toString('base64'))],
      ['334', () => say(Buffer.from(config.gmail.password).toString('base64'))],
      ['235', () => say(`MAIL FROM:<${config.gmail.user}>`)],
      ['250', () => say(`RCPT TO:<${to}>`)],
      ['250', () => say('DATA')],
      ['354', () => say(`${message({ to, subject, text, replyTo }).replace(/^\./gm, '..')}\r\n.`)],
      ['250', () => { say('QUIT'); done = true; resolve(); }],
    ];
    function onData(d) {
      buf += d.toString();
      const last = buf.split('\r\n').filter(Boolean).pop() || '';
      if (!/^\d{3} /.test(last)) return;
      buf = '';
      if (done || step >= steps.length) return;
      const [code, next] = steps[step++];
      if (!last.startsWith(code)) return fail(new Error(`The mail server answered: ${last.slice(0, 120)}`));
      next();
    }
    sock.setTimeout(20000, () => fail(new Error('The mail server did not answer in time.')));
    sock.on('data', onData);
    sock.on('error', fail);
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
