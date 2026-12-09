// Every message from Contact us that is not spam reaches the teacher's inbox
// by email, with Reply-To set to the sender; spam waits on Groups and access
// (decision of 9 December 2026).
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, db, stop, signInDev } from './helpers.js';
import { useTestTransport, sent } from '../server/mail.js';
import { retentionCheck } from '../server/retention.js';

after(stop);
useTestTransport();
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'dana.k@gmail.com', institution: 'Test', code: 'c-1', programme: 'ase' } });
const post = form => req('POST', '/contact', { form: { topic: 'Something else', ...form } });

test('a message is emailed to the teacher sign-in address, with Reply-To the sender', async () => {
  await post({ name: 'Visitor V', email: 'visitor.v@gmail.com', topic: 'My program', body: 'Where are the project instructions?' });
  const m = sent.find(x => x.replyTo === 'visitor.v@gmail.com');
  assert.ok(m);
  assert.equal(m.to, 'teacher@example.com');
  assert.equal(m.subject, 'Contact us: My program');
  assert.match(m.text, /Where are the project instructions\?/);
  assert.match(m.text, /Visitor V <visitor\.v@gmail\.com>/);
});

test('advertising, links and bots are kept as spam and not emailed', async () => {
  await post({ email: 'seo.one@gmail.com', body: 'We can improve your Google ranking with SEO.' });
  await post({ email: 'link.one@gmail.com', body: 'Look at https://example.com' });
  await post({ email: 'bot.one@gmail.com', body: 'Hello there', company: 'Acme' });
  for (const e of ['seo.one@gmail.com', 'link.one@gmail.com', 'bot.one@gmail.com']) {
    assert.equal(db.get('SELECT spam FROM messages WHERE email = ?', e).spam, 1, e);
    assert.ok(!sent.some(x => x.replyTo === e), e);
  }
  const page = (await req('GET', '/teacher/access', { jar: teacher.jar })).text;
  assert.match(page, /Not spam: email it to me/);
});

test('a student is never spam, even with a link', async () => {
  await post({ email: 'dana.k@gmail.com', body: 'My repo is https://github.com/dana/tribunal and the price of OpenRouter worries me.' });
  assert.equal(db.get("SELECT spam FROM messages WHERE email = 'dana.k@gmail.com'").spam, 0);
  assert.ok(sent.some(x => x.replyTo === 'dana.k@gmail.com'));
});

test('not spam sends the message to the teacher', async () => {
  const m = db.get("SELECT id FROM messages WHERE email = 'seo.one@gmail.com'");
  await req('POST', '/teacher/access/notspam', { jar: teacher.jar, form: { id: m.id } });
  assert.equal(db.get('SELECT spam FROM messages WHERE id = ?', m.id).spam, 0);
  assert.ok(sent.some(x => x.replyTo === 'seo.one@gmail.com'));
});

test('spam is deleted after 30 days', () => {
  retentionCheck(Date.now() + 31 * 864e5);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM messages WHERE email = 'link.one@gmail.com'").n, 0);
  assert.equal(db.get("SELECT COUNT(*) AS n FROM messages WHERE email = 'dana.k@gmail.com'").n, 1);
});
