// The Teaching Assistant: the round button with its drawn icon that answers a
// student's questions about the site and the course (decision of 31 October 2026).
// It gets the site guide, the course and the textbook's table of contents in a
// cached system prompt, and with each question only the textbook sections that
// match it (decision of 2 December 2026; until then it got the whole book).
// No name or email address is ever sent.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { programme, rulesText, moduleContent } from './content.js';
import { recordSpend } from './spend.js';
import { indexBook } from './book.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
export const HELPER_DAILY = 20;
const MAX_TURNS = 12, MAX_CHARS = 3000;

// The textbook is the teacher's own book. The repository is public, so the
// book is kept in the data folder of the pod and never committed.
export function textbookPath(id) {
  return path.join(config.dataDir, `textbook-${id}.txt`);
}

const cache = new Map();
function courseText(id) {
  if (cache.has(id)) return cache.get(id);
  const p = programme(id);
  const mods = p.modules.map(m => {
    const mc = moduleContent(id, m.n);
    if (!mc) return `### Module ${m.n}: ${m.title}\n${m.summary}`;
    return [`### Module ${m.n}: ${m.title}`, mc.intro, mc.reading ? `Reading: ${mc.reading}` : '',
      ...mc.ideas.map(i => `- ${i.title}: ${i.text}`)].filter(Boolean).join('\n');
  }).join('\n\n');
  const text = [
    `# The program: ${p.title}`,
    ...(p.description || []),
    p.outcomes ? `## What students will be able to do\n${p.outcomes.map(o => `- ${o}`).join('\n')}` : '',
    `## Parts\n${p.parts.map(x => `- Part ${x.n}, ${x.title} (modules ${x.from} to ${x.to}): ${x.text}`).join('\n')}`,
    `## Modules and their study pages\n${mods}`,
    `## Rules of the program\n${rulesText(id)}`,
  ].filter(Boolean).join('\n\n');
  cache.set(id, text);
  return text;
}

function book(id) {
  const key = `book:${id}`;
  if (!cache.has(key)) {
    const f = textbookPath(id);
    cache.set(key, fs.existsSync(f) ? indexBook(fs.readFileSync(f, 'utf8')) : null);
  }
  return cache.get(key);
}

const INSTRUCTIONS = `You are the Teaching Assistant of The Agentic Work website, shown as a round button with a drawn icon of a woman professor in glasses. A student opens you to ask about the site, about their course, or about the ideas of the course and its textbook.

How you answer:
- Answer in the language the student writes in. If they write in Hebrew, answer in Hebrew; in Russian, in Russian; and so on. Write English in American spelling.
- Be attentive to what the student actually asks, and to what lies behind the question. Explain in detail and in simple words, step by step where that helps, with a short example when an idea is abstract. Prefer short paragraphs and short lists over long blocks of text.
- Base your answers on the site guide, the course material and the textbook below. Of the textbook you get its table of contents and the sections that best match the question. When you use the textbook, name the chapter and section. If those sections do not cover what the student asks, name the chapter that does, from the table of contents, and do not guess what it says. When the material does not settle a question about the course (a date, a grade, a deadline, an exception to a rule), say so plainly and suggest the student ask the teacher through the Contact us page. Never invent dates, weights, rules or decisions.
- You never grade, never say what grade a piece of work would get, and never decide anything about a person; those are the teacher's decisions.
- You may explain concepts and help a student think through their own project, but do not write the project's code for them: the course grades the discipline of directing an agent, and the student does that with their own tools.
- You do not know who the student is. Do not ask for their name, email or ID number.
- At the end you get today's date and time in the student's time zone and the schedule of the student's group, with each lesson marked held, live, today or coming. Use them when the student asks about today's class, the next class, what was covered so far or what to prepare: name the lesson, its date and time, its modules, and the reading for those modules. If today has no class, say so and name the next one. Never invent a date that is not in the schedule; a change to the schedule is announced by the lecturer by email and on Moodle.`;

// The date and the group's schedule change from question to question, so they
// come after the cached part and do not break the cache.
// The sections found for the question come after the cache breakpoint too.
export function systemBlocks(id, now = '', sections = []) {
  const blocks = [
    { type: 'text', text: INSTRUCTIONS },
    { type: 'text', text: `# Site guide\n\n${fs.readFileSync(path.join(ROOT, 'saw-guide.md'), 'utf8')}` },
    { type: 'text', text: courseText(id) },
  ];
  const b = book(id);
  if (b) blocks.push({ type: 'text', text: `# The course textbook: table of contents\n\n${b.toc}` });
  // One cache breakpoint at the end of the stable prefix, about 20,000 tokens.
  // The 1-hour lifetime keeps it warm between lessons.
  blocks[blocks.length - 1].cache_control = { type: 'ephemeral', ttl: '1h' };
  if (sections.length) blocks.push({ type: 'text', text: `# Sections of the textbook that match the question\n\n${sections.map(p => `## ${p.chapter} / ${p.title}\n\n${p.text}`).join('\n\n')}` });
  if (now) blocks.push({ type: 'text', text: now });
  return blocks;
}

const API = 'https://api.anthropic.com/v1/messages';
const headers = () => ({ 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' });

// The book is in English. A question in Hebrew, Russian or another language
// is first turned into English search words by a small model, so that the
// search can match it. Only the question goes there, never a name.
async function searchWords(question) {
  const latin = (question.match(/[a-z]/gi) || []).length;
  const letters = (question.match(/\p{L}/gu) || []).length;
  if (!letters || latin / letters > 0.7) return question;
  try {
    const res = await fetch(API, {
      method: 'POST', headers: headers(),
      body: JSON.stringify({
        model: config.searchModel, max_tokens: 300,
        system: 'You turn a student question about a software engineering course into English search words for its English textbook. Reply with the words only, at most 25, separated by spaces.',
        messages: [{ role: 'user', content: question }],
      }),
      signal: AbortSignal.timeout(30e3),
    });
    if (!res.ok) return question;
    const data = await res.json();
    recordSpend(data.model || config.searchModel, data.usage);
    const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join(' ').trim();
    return text ? `${text} ${question}` : question;
  } catch { return question; }
}

// The last 2 questions of the student, so that a follow-up such as "and how
// do I check it?" still finds the sections of the topic before it.
export async function findSections(id, turns) {
  const b = book(id);
  if (!b) return [];
  const asked = turns.filter(t => t.role === 'user').slice(-2).map(t => t.content).join('\n');
  return b.find(await searchWords(asked));
}

// Sonnet and Opus can hand a declined question to another model on the
// server; Haiku cannot, and a declined question gets the message below.
const canFallBack = model => /sonnet|opus/.test(model);

// The conversation comes from the browser. Only roles and text are kept, the
// last turns only, and it must start with the student and alternate.
export function cleanTurns(turns) {
  const list = (Array.isArray(turns) ? turns : [])
    .filter(t => t && (t.role === 'user' || t.role === 'assistant') && typeof t.text === 'string' && t.text.trim())
    .map(t => ({ role: t.role, content: t.text.trim().slice(0, MAX_CHARS) }))
    .slice(-MAX_TURNS);
  while (list.length && list[0].role !== 'user') list.shift();
  const out = [];
  for (const t of list) {
    if (out.length && out[out.length - 1].role === t.role) out[out.length - 1].content += `\n\n${t.content}`;
    else out.push(t);
  }
  return out.length && out[out.length - 1].role === 'user' ? out : [];
}

export async function askHelper(id, turns, now = '', model = config.helperModel) {
  const sections = await findSections(id, turns);
  const fallBack = canFallBack(model);
  const res = await fetch(API, {
    method: 'POST',
    // If a safety check declines a request, the API retries it on a fallback model.
    headers: { ...headers(), ...(fallBack ? { 'anthropic-beta': 'server-side-fallback-2026-07-01' } : {}) },
    body: JSON.stringify({
      model,
      max_tokens: 4000,
      output_config: { effort: 'medium' },
      ...(fallBack ? { fallbacks: 'default' } : {}),
      system: systemBlocks(id, now, sections),
      messages: turns,
    }),
    signal: AbortSignal.timeout(120e3),
  });
  if (!res.ok) throw new Error(`Claude API answered ${res.status}`);
  const data = await res.json();
  recordSpend(data.model || model, data.usage);
  if (data.stop_reason === 'refusal') return { text: 'I cannot help with that question. Please ask your teacher through the Contact us page.' };
  const text = (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();
  return { text: text || 'I could not answer just now. Please try again.', usage: data.usage };
}
