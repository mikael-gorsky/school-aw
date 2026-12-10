// Course files for each group (decision of 9 December 2026): uploads and
// links, for one or several groups, downloads recorded per student.
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { req, signInDev, db, stop, base, realFetch } from './helpers.js';

after(stop);
const teacher = await signInDev('teacher@example.com');
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.one@gmail.com', institution: 'Test', code: 'f-1', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.two@gmail.com', institution: 'Test', code: 'f-2', programme: 'ase' } });
await req('POST', '/teacher/access/permit', { jar: teacher.jar, form: { emails: 'f.three@gmail.com', institution: 'Test', code: 'f-3', programme: 'ase' } });
const g1 = db.get("SELECT id FROM groups WHERE code = 'f-1'").id, g2 = db.get("SELECT id FROM groups WHERE code = 'f-2'").id;
const upload = (jar, q, body, type = 'application/pdf') => realFetch(`${base}/teacher/files/upload?${new URLSearchParams(q)}`, { method: 'POST', headers: { cookie: jar.cookie, 'content-type': type }, body });

// The AI that writes descriptions is replaced by a stub that says what it got.
const aiCalls = [];
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('https://openrouter.ai/api')) return realFetch(url, opts);
  const body = JSON.parse(opts.body);
  aiCalls.push(body);
  return new Response(JSON.stringify({ choices: [{ message: { content: 'The slides of lesson 1: agents, context files and tests.' }, finish_reason: 'stop' }], usage: { cost: 0.001 } }), { status: 200 });
};
const settled = async id => { for (let i = 0; i < 100 && db.get('SELECT desc_state FROM files WHERE id = ?', id).desc_state === 'writing'; i++) await new Promise(r => setTimeout(r, 20)); };

test('an upload waits unseen until the teacher publishes it, with the description the site wrote', async () => {
  const r = await upload(teacher.jar, { groups: `${g1},${g2}`, filename: 'Lesson 1 slides.pdf' }, Buffer.from('%PDF-1.4 sample'));
  assert.equal(r.status, 200);
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  assert.equal(f.size, 15);
  assert.equal(f.published, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM file_groups WHERE file_id = ?', f.id).n, 2);
  await settled(f.id);
  assert.equal(db.get('SELECT description FROM files WHERE id = ?', f.id).description, 'The slides of lesson 1: agents, context files and tests.');
  // The PDF went to the PDF reader, and nothing about a student went with it.
  const call = aiCalls.at(-1);
  assert.equal(call.plugins[0].id, 'file-parser');
  assert.match(call.messages.at(-1).content[1].file.file_data, /^data:application\/pdf;base64,/);
  const s = await signInDev('f.one@gmail.com');
  assert.doesNotMatch((await req('GET', '/program', { jar: s.jar })).text, /Lesson 1 slides/);
  assert.equal((await req('GET', `/files/${f.id}`, { jar: s.jar })).status, 404);
  const page = (await req('GET', '/teacher/files', { jar: teacher.jar })).text;
  assert.match(page, /New files[\s\S]*Students see a file once you publish it\.[\s\S]*agents, context files and tests/);
  // The teacher changes the description and publishes.
  await req('POST', '/teacher/files/publish', { jar: teacher.jar, form: { publish: String(f.id), [`name_${f.id}`]: 'Lesson 1 slides', [`description_${f.id}`]: 'The slides of lesson 1.' } });
  assert.match((await req('GET', '/program', { jar: s.jar })).text, /Lesson 1 slides[\s\S]*The slides of lesson 1\./);
  const d = await realFetch(`${base}/files/${f.id}`, { headers: { cookie: s.jar.cookie } });
  assert.equal(d.status, 200);
  assert.match(d.headers.get('content-disposition'), /attachment; filename="Lesson 1 slides\.pdf"/);
  assert.equal(await d.text(), '%PDF-1.4 sample');
  const u = db.get("SELECT id FROM users WHERE email = 'f.one@gmail.com'");
  assert.equal(db.get('SELECT COUNT(*) AS n FROM downloads WHERE file_id = ? AND user_id = ?', f.id, u.id).n, 1);
  assert.match((await req('GET', '/teacher/files', { jar: teacher.jar })).text, /downloaded by 1 of 1/);
});

test('several uploads are published together; a file the site cannot read asks for a description', async () => {
  await upload(teacher.jar, { groups: String(g1), filename: 'diagram.png' }, Buffer.from('png bytes'), 'image/png');
  await upload(teacher.jar, { groups: String(g1), filename: 'notes.pdf' }, Buffer.from('%PDF-1.4 notes'));
  const png = db.get("SELECT * FROM files WHERE name = 'diagram'"), pdf = db.get("SELECT * FROM files WHERE name = 'notes'");
  assert.equal(png.desc_state, 'failed');
  await settled(pdf.id);
  const page = (await req('GET', '/teacher/files', { jar: teacher.jar })).text;
  assert.match(page, /The site could not read this file\. Write the description yourself\./);
  assert.match(page, /Publish all/);
  await req('POST', '/teacher/files/publish', { jar: teacher.jar, form: { publish: 'all', [`name_${png.id}`]: 'Architecture diagram', [`description_${png.id}`]: 'The diagram from lesson 2.', [`name_${pdf.id}`]: 'notes', [`description_${pdf.id}`]: db.get('SELECT description FROM files WHERE id = ?', pdf.id).description } });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM files WHERE published = 0').n, 0);
  assert.equal(db.get('SELECT name FROM files WHERE id = ?', png.id).name, 'Architecture diagram');
  const s = await signInDev('f.one@gmail.com');
  assert.match((await req('GET', '/program', { jar: s.jar })).text, /Architecture diagram[\s\S]*The diagram from lesson 2\./);
});

test('the text of PowerPoint and Word files is read on the site, and descriptions are cut at 200 characters', async () => {
  const zlib = await import('node:zlib');
  const { officeText, fit } = await import('../server/describe.js');
  // A minimal zip archive, one entry stored and one compressed.
  const zip = entries => {
    const locals = [], centrals = []; let off = 0;
    for (const [name, text, deflate] of entries) {
      const raw = Buffer.from(text), data = deflate ? zlib.deflateRawSync(raw) : raw, n = Buffer.from(name), crc = zlib.crc32(raw);
      const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(deflate ? 8 : 0, 8); h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(raw.length, 22); h.writeUInt16LE(n.length, 26);
      const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(deflate ? 8 : 0, 10); c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(raw.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(off, 42);
      locals.push(h, n, data); centrals.push(c, n); off += 30 + n.length + data.length;
    }
    const cd = Buffer.concat(centrals), e = Buffer.alloc(22);
    e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
    return Buffer.concat([...locals, cd, e]);
  };
  const slide = t => `<p:sld><a:p><a:r><a:t>${t}</a:t></a:r></a:p><a:p><a:r><a:t>Tests &amp; context</a:t></a:r></a:p></p:sld>`;
  const pptx = zip([['ppt/slides/slide10.xml', slide('Ten'), true], ['ppt/slides/slide2.xml', slide('Two'), false], ['ppt/presentation.xml', '<x/>', true]]);
  assert.equal(officeText(pptx, '.pptx'), 'Slide 1: Two / Tests & context\nSlide 2: Ten / Tests & context');
  const docx = zip([['word/document.xml', '<w:document><w:p><w:r><w:t xml:space="preserve">Project </w:t></w:r><w:r><w:t>brief</w:t></w:r></w:p><w:p><w:r><w:t>Due in week 6</w:t></w:r></w:p></w:document>', true]]);
  assert.equal(officeText(docx, '.docx'), 'Project brief\nDue in week 6');
  const long = `${'An introduction to agents and the tools they use in a project. '.repeat(3)}More.`;
  assert.ok(fit(long).length <= 200);
  assert.match(fit(long), /\.$/);
});

test('a student of another group can neither see nor download the file', async () => {
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  const s = await signInDev('f.three@gmail.com');
  assert.doesNotMatch((await req('GET', '/program', { jar: s.jar })).text, /Lesson 1 slides/);
  assert.equal((await req('GET', `/files/${f.id}`, { jar: s.jar })).status, 404);
  assert.equal((await req('GET', `/files/${f.id}`)).status, 401);
});

test('a link is recorded and sends the student on', async () => {
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Lecture video'], ['url', 'https://u.pcloud.link/publink/show?code=abc'], ['groups', String(g2)]] });
  const f = db.get("SELECT * FROM files WHERE name = 'Lecture video'");
  assert.equal(f.published, 1);
  const s = await signInDev('f.two@gmail.com');
  const r = await req('GET', `/files/${f.id}`, { jar: s.jar });
  assert.equal(r.status, 303);
  assert.equal(r.location, 'https://u.pcloud.link/publink/show?code=abc');
  assert.equal(db.get('SELECT COUNT(*) AS n FROM downloads WHERE file_id = ?', f.id).n, 1);
});

test('only https links, a description of at most 200 characters, and no upload by a student', async () => {
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Bad link'], ['url', 'http://example.com/x'], ['groups', String(g1)]] });
  assert.equal(db.get("SELECT COUNT(*) AS n FROM files WHERE name = 'Bad link'").n, 0);
  await req('POST', '/teacher/files/link', { jar: teacher.jar, form: [['name', 'Long'], ['url', 'https://example.com/x'], ['description', 'x'.repeat(300)], ['groups', String(g1)]] });
  assert.equal(db.get("SELECT description FROM files WHERE name = 'Long'").description.length, 200);
  const s = await signInDev('f.one@gmail.com');
  assert.equal((await upload(s.jar, { name: 'Mine', groups: String(g1), filename: 'a.pdf' }, Buffer.from('x'))).status, 403);
});

test('deleting a file removes it for every group', async () => {
  const f = db.get("SELECT * FROM files WHERE name = 'Lesson 1 slides'");
  await req('POST', '/teacher/files/delete', { jar: teacher.jar, form: { id: f.id } });
  assert.equal(db.get('SELECT COUNT(*) AS n FROM files WHERE id = ?', f.id).n, 0);
  assert.equal(db.get('SELECT COUNT(*) AS n FROM file_groups WHERE file_id = ?', f.id).n, 0);
});
