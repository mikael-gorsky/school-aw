// The site writes the description of an uploaded course file from its text
// (decision of 10 December 2026). The teacher can change it before publishing.
// PowerPoint and Word files are read here: they are zip archives of XML, read
// with node:zlib, so no package is needed. A PDF cannot be read reliably
// without one, so it goes to OpenRouter's free PDF text reader. Only the
// teacher's file goes to the AI, never anything about a student.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { config } from './config.js';
import { chat } from './openrouter.js';
import { recordCost, aiStopped } from './spend.js';

export const DESC_MAX = 200;
const TEXT_MAX = 12000; // enough to say what a file covers, and cheap
const PDF_MAX = 30 * 1024 * 1024; // a larger PDF is not sent

// The entries of a zip archive, from its central directory.
export function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('not a zip archive');
  const count = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const entries = new Map();
  for (let n = 0; n < count && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20);
    const nameLen = buf.readUInt16LE(p + 28), extraLen = buf.readUInt16LE(p + 30), commentLen = buf.readUInt16LE(p + 32);
    const local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nameLen);
    entries.set(name, () => {
      const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const data = buf.subarray(start, start + size);
      return method === 8 ? zlib.inflateRawSync(data) : Buffer.from(data);
    });
    p += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const decode = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');

// The text of the paragraphs of an Office XML part: runs <x:t> joined, one
// line per paragraph <x:p>.
function xmlText(xml, ns) {
  return xml.split(new RegExp(`</${ns}:p>`)).map(par => [...par.matchAll(new RegExp(`<${ns}:t(?:\\s[^>]*)?>([^<]*)</${ns}:t>`, 'g'))].map(m => decode(m[1])).join(''))
    .map(s => s.trim()).filter(Boolean).join('\n');
}

export function officeText(buf, ext) {
  const z = unzip(buf);
  if (ext === '.docx') return z.has('word/document.xml') ? xmlText(z.get('word/document.xml')().toString('utf8'), 'w') : '';
  if (ext === '.pptx') {
    const slides = [...z.keys()].filter(k => /^ppt\/slides\/slide\d+\.xml$/.test(k)).sort((a, b) => Number(a.match(/\d+/)[0]) - Number(b.match(/\d+/)[0]));
    return slides.map((k, i) => `Slide ${i + 1}: ${xmlText(z.get(k)().toString('utf8'), 'a').replace(/\n/g, ' / ')}`).join('\n');
  }
  return '';
}

const PROMPT = `You write the description of a course file that a teacher shares with students. From the text of the file, say in 1 or 2 sentences what it covers, so a student knows whether to open it. At most ${DESC_MAX} characters. Plain English, American spelling, digits for numbers. Do not start with "This file", "This presentation" or "This document". Reply with the description only.`;

// Cuts a description to the limit at the end of a sentence, else of a word.
export function fit(text) {
  const t = String(text || '').replace(/\s+/g, ' ').replace(/^["“]|["”]$/g, '').trim();
  if (t.length <= DESC_MAX) return t;
  const cut = t.slice(0, DESC_MAX);
  const dot = cut.lastIndexOf('. ');
  return dot > 80 ? cut.slice(0, dot + 1) : `${cut.slice(0, cut.lastIndexOf(' '))}…`;
}

// The description of a stored file, or null when the site cannot read it.
export async function describe(file, name) {
  if (!config.openrouterKey || aiStopped()) return null;
  const ext = path.extname(file).toLowerCase();
  let content;
  if (ext === '.pptx' || ext === '.docx') {
    const text = officeText(fs.readFileSync(file), ext).slice(0, TEXT_MAX);
    if (text.replace(/Slide \d+:/g, '').trim().length < 20) return null;
    content = `File name: ${name}\n\n${text}`;
  } else if (ext === '.pdf') {
    if (fs.statSync(file).size > PDF_MAX) return null;
    content = [{ type: 'text', text: `File name: ${name}` }, { type: 'file', file: { filename: `${path.basename(name)}.pdf`, file_data: `data:application/pdf;base64,${fs.readFileSync(file).toString('base64')}` } }];
  } else return null;
  const r = await chat({
    key: config.openrouterKey, model: config.filesModel, system: PROMPT, maxTokens: 400, timeout: 120e3,
    messages: [{ role: 'user', content }],
    ...(ext === '.pdf' ? { plugins: [{ id: 'file-parser', pdf: { engine: 'pdf-text' } }] } : {}),
  });
  recordCost(r.cost);
  return fit(r.text) || null;
}
