// Finds the parts of the course textbook that bear on a student's question
// (decision of 2 December 2026). Sending the whole book with every question
// cost about $0.50 a question; sending its table of contents and the few
// sections that match costs a small fraction of that. The book is split at its
// numbered chapter and section headings, and long parts are cut further, so
// that each piece is short enough to send several. Pieces are ranked with
// BM25, a standard way of scoring a text by the rare words it shares with a
// question. No package is needed for it.

const STOP = new Set(('a an and are as at be but by can do does for from has have how i if in into is it its '
  + 'me my no not of on or our so that the their them then there these they this to was we what when where '
  + 'which who why will with would you your about also more most one should than too very just any all each '
  + 'other some such only own same both few many much may might must shall could been being were did done '
  + 'tell explain please').split(' '));

// Lowercase words without endings, so that "agents" finds "agent" and
// "verifying" finds "verify".
export function words(text) {
  return (String(text).toLowerCase().match(/[a-z][a-z0-9-]+/g) || [])
    .filter(w => !STOP.has(w))
    .map(w => w.replace(/(ing|ed|es|s)$/, '') || w)
    .filter(w => w.length > 1);
}

const MAX_PIECE = 6000; // characters; about 1,500 tokens

// A chapter heading starts at the margin with its number: "7 Context
// Engineering: The Agent's Briefing". A section heading adds its number within
// the chapter: "7.2 What the Agent Sees". Lines in the table of contents and
// the numbered exercises are indented, so they are not taken as headings.
const CHAPTER = /^(\d{1,2}) ([A-Z][^\n]{2,90})$/;
const SECTION = /^(\d{1,2})\.(\d{1,2}) ([A-Z][^\n]{2,90})$/;
const UNNUMBERED = /^(How to Read|The Running Project|Appendix|Glossary|What This Book Draws On)/;

export function splitBook(text) {
  const lines = String(text).split('\n');
  const pieces = [];
  const toc = [];
  let chapter = 'Front matter', title = 'Front matter', buf = [];
  const flush = () => {
    const body = buf.join('\n').trim();
    buf = [];
    if (!body) return;
    // A long part is cut at paragraph ends into pieces of at most MAX_PIECE.
    let part = '';
    const parts = [];
    for (const para of body.split(/\n/)) {
      if (part && part.length + para.length > MAX_PIECE) { parts.push(part); part = ''; }
      part += (part ? '\n' : '') + para;
    }
    if (part) parts.push(part);
    // The table of contents is a list of indented titles; it is sent whole
    // anyway, so it is not offered as a match.
    const lines = body.split('\n');
    if (lines.filter(l => /^\s{2,}\S/.test(l) && l.length < 90).length > lines.length * 0.6) return;
    parts.forEach((p, i) => pieces.push({
      chapter, title: parts.length > 1 ? `${title} (part ${i + 1} of ${parts.length})` : title, text: p,
    }));
  };
  for (const line of lines) {
    const s = line.match(SECTION), c = !s && line.match(CHAPTER);
    if (s || c) {
      flush();
      // The parts before chapter 1 and after chapter 14 restart their own
      // numbering; they are named by title alone.
      if (c) { const t = c[2].trim(); chapter = UNNUMBERED.test(t) ? t : `Chapter ${c[1]}: ${t}`; title = chapter; toc.push(chapter); }
      else { title = `${s[1]}.${s[2]} ${s[3].trim()}`; toc.push(`  ${title}`); }
    }
    buf.push(line);
  }
  flush();
  for (const p of pieces) { p.words = words(`${p.title} ${p.text}`); p.len = p.words.length; }
  return { pieces, toc: toc.join('\n') };
}

// Builds a ranker for one book. It returns the best pieces for a question, in
// the order they appear in the book, up to `budget` characters in all.
export function indexBook(text) {
  const { pieces, toc } = splitBook(text);
  const df = new Map();
  for (const p of pieces) for (const w of new Set(p.words)) df.set(w, (df.get(w) || 0) + 1);
  const avg = pieces.reduce((s, p) => s + p.len, 0) / (pieces.length || 1);
  const N = pieces.length;
  const k1 = 1.2, b = 0.75;
  const tf = pieces.map(p => { const m = new Map(); for (const w of p.words) m.set(w, (m.get(w) || 0) + 1); return m; });

  function find(question, { budget = 30000, max = 8 } = {}) {
    const q = [...new Set(words(question))];
    if (!q.length) return [];
    const scored = pieces.map((p, i) => {
      let s = 0;
      for (const w of q) {
        const f = tf[i].get(w);
        if (!f) continue;
        const idf = Math.log(1 + (N - df.get(w) + 0.5) / (df.get(w) + 0.5));
        s += idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * p.len / avg));
      }
      return { i, s };
    }).filter(x => x.s > 0).sort((x, y) => y.s - x.s);
    const chosen = [];
    let used = 0;
    for (const { i } of scored) {
      if (chosen.length >= max) break;
      if (used + pieces[i].text.length > budget) continue;
      chosen.push(i);
      used += pieces[i].text.length;
    }
    return chosen.sort((x, y) => x - y).map(i => pieces[i]);
  }
  return { find, toc, count: pieces.length };
}
