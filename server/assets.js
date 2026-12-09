// The site's own files: stylesheet, script, icon. The owner found that moving
// from page to page took 5 to 10 seconds (26 November 2026): each page made the
// browser fetch these files again over the network. Now each page links them
// with a version taken from their content, and the browser keeps that version
// for a year. A change to a file changes its version, so the browser never
// keeps an old copy after a deploy. The files are read once, when the server
// starts, because every deploy restarts it.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = {
  '/static/app.css': ['public/app.css', 'text/css; charset=utf-8'],
  '/static/app.js': ['public/app.js', 'text/javascript; charset=utf-8'],
  // The Teaching Assistant icon, also the site's favicon (decision of 31 October 2026).
  '/static/assistant.svg': ['public/assistant.svg', 'image/svg+xml'],
  // The instructor's photo on the home page, sent by the owner (9 December 2026).
  '/static/instructor.jpg': ['public/instructor.jpg', 'image/jpeg'],
  // The CSV reader runs in the browser, so that a Moodle export never leaves the
  // teacher's computer with its other columns (decision of 27 October 2026).
  '/static/csv.js': ['server/csv.js', 'text/javascript; charset=utf-8'],
};
const ALIASES = { '/favicon.ico': '/static/assistant.svg' };

const hash = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
const loaded = {};
for (const [url, [file, type]] of Object.entries(FILES)) loaded[url] = { body: fs.readFileSync(path.join(ROOT, file)), type };
// app.js imports csv.js, so its text names the current version of csv.js
// before its own version is taken.
loaded['/static/csv.js'].v = hash(loaded['/static/csv.js'].body);
loaded['/static/app.js'].body = Buffer.from(String(loaded['/static/app.js'].body).replaceAll("'/static/csv.js'", `'/static/csv.js?v=${loaded['/static/csv.js'].v}'`));
for (const f of Object.values(loaded)) f.v = hash(f.body);

// The address to put in a page, with the version of the file.
export const asset = url => `${url}?v=${loaded[url].v}`;

// Answers a request for one of the files, or returns null when the address is
// not one of them.
export function serveAsset(pathname, search, ifNoneMatch) {
  const f = loaded[ALIASES[pathname] || pathname];
  if (!f) return null;
  const etag = `"${f.v}"`;
  const current = new URLSearchParams(search).get('v') === f.v;
  const headers = { 'content-type': f.type, etag, 'cache-control': current ? 'public, max-age=31536000, immutable' : 'no-cache' };
  if (ifNoneMatch === etag) return { status: 304, body: '', headers };
  return { status: 200, body: f.body, headers };
}
