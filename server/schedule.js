// The semester schedule: the date, time and content of every meeting of each
// group, imported from the teacher's schedule (decision of 1 November 2026).
// The site and the Teaching Assistant read the date in the program's time
// zone, so that "today's class" means the same day for the student and the
// teacher: Israel time for ASE at HIT, India time for Plaksha (tz.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, get, run, log } from './db.js';
import { addLesson, lessonsOf } from './model.js';
import { ensureLessonQuizzes } from './quiz.js';
import { lessonModules, lessonTitle, words } from './content.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'content');
import { currentZone, zoneName, zoneOfProgramme } from './tz.js';

export function scheduleFile(progId) {
  const f = path.join(ROOT, progId, 'schedule.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

// Minutes that the zone's time is ahead of UTC at a moment.
function offsetAt(ms, tz = currentZone()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
    .formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - ms) / 60e3;
}
// A wall-clock date and time in the current zone, as an ISO time in UTC.
export function israelToIso(date, time, tz = currentZone()) {
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, h, min);
  return new Date(guess - offsetAt(guess - offsetAt(guess, tz) * 60e3, tz) * 60e3).toISOString();
}
// The day in the current zone, as YYYY-MM-DD.
export const israelDay = (t = new Date(), tz = currentZone()) => new Date(t).toLocaleDateString('en-CA', { timeZone: tz });

// Writes the schedule into the lessons of each group. A lesson that already
// exists keeps its state, its answers and its Zoom link; it gets the new date,
// time and note, and new quizzes only if its modules changed and nobody has
// answered yet.
export function importSchedule(progId, sched = scheduleFile(progId)) {
  if (!sched) return { groups: 0, lessons: 0 };
  let groups = 0, lessons = 0;
  for (const gs of sched.groups) {
    // "*" stands for every group of the program, for a course whose group
    // numbers are not known when the schedule is written (Plaksha, 9 December 2026).
    const gl = gs.code === '*' ? all('SELECT * FROM groups WHERE programme = ? AND is_demo = 0', progId) : [get('SELECT * FROM groups WHERE code = ? AND programme = ? AND is_demo = 0', gs.code, progId)].filter(Boolean);
    for (const g of gl) {
      groups++;
      // A date may carry its own times, for a day with 2 sessions at different hours.
      gs.dates.forEach((entry, i) => {
        const date = typeof entry === 'string' ? entry : entry.date;
        const from = (typeof entry === 'object' && entry.from) || gs.from, to = (typeof entry === 'object' && entry.to) || gs.to;
        const plan = sched.lessons.find(l => l.n === i + 1);
        if (!plan) return;
        const tz = sched.timeZone || currentZone();
        const startsAt = israelToIso(date, from, tz), endsAt = israelToIso(date, to, tz);
        const note = plan.note || null, room = gs.room || null;
        const old = get('SELECT * FROM lessons WHERE group_id = ? AND number = ?', g.id, plan.n);
        if (!old) {
          addLesson(g.id, plan.n, plan.modules, startsAt, null, { endsAt, note, room });
        } else {
          run('UPDATE lessons SET starts_at = ?, ends_at = ?, note = ?, room = ? WHERE id = ?', startsAt, endsAt, note, room, old.id);
          if (JSON.stringify(lessonModules(old)) !== JSON.stringify(plan.modules)) {
            const answered = get('SELECT 1 FROM answers a JOIN items i ON i.id = a.item_id WHERE i.lesson_id = ? LIMIT 1', old.id);
            if (!answered) {
              run('UPDATE lessons SET module = ?, modules = ? WHERE id = ?', plan.modules[0] || 0, JSON.stringify(plan.modules), old.id);
              run('DELETE FROM items WHERE lesson_id = ?', old.id);
              ensureLessonQuizzes(get('SELECT * FROM lessons WHERE id = ?', old.id), progId);
            }
          }
        }
        lessons++;
      });
      // A test after a session closes when the next session starts, so a session
      // knows its test's window only once the next one exists. With all sessions
      // in place, each gets the tests it still lacks, such as one that is open now
      // when a group is made in the middle of a course.
      for (const l of all('SELECT * FROM lessons WHERE group_id = ? AND starts_at IS NOT NULL', g.id)) ensureLessonQuizzes(l, progId);
  }
  }
  log('registrar', `imported the ${sched.term || ''} schedule: ${lessons} ${words(progId).many} in ${groups} groups`.replace('  ', ' '));
  return { groups, lessons };
}

// Where a lesson stands on a given moment: held, live, today or coming.
// A lesson is live while the calendar says it runs (decision of 9 December 2026).
export function lessonPhase(l, t = new Date()) {
  if (l.state === 'ended') return 'held';
  if (!l.starts_at) return 'coming';
  const end = l.ends_at ? Date.parse(l.ends_at) : Date.parse(`${l.starts_at.slice(0, 10)}T23:59:59.999Z`);
  if (end < +t) return 'held';
  if (l.ends_at && Date.parse(l.starts_at) <= +t) return 'live';
  return israelDay(l.starts_at) === israelDay(t) ? 'today' : 'coming';
}

const fmt = (iso, o) => new Date(iso).toLocaleString('en-US', { timeZone: currentZone(), ...o });
export const dayLabel = iso => fmt(iso, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
export const timeLabel = iso => fmt(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

// The text the Teaching Assistant gets with each question: today's date and
// the schedule of the student's group, by group code only. It holds no name,
// no address and nothing else about the student.
export function scheduleContext(group, t = new Date()) {
  const tz = zoneOfProgramme(group ? group.programme : null);
  const lines = [`Today is ${new Date(t).toLocaleString('en-US', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}, ${zoneName(tz)}.`];
  if (!group) return lines.join('\n');
  const ls = lessonsOf(group.id);
  // The program's word for a meeting: class, or session at Plaksha (decision
  // of 13 December 2026).
  const w = words(group.programme);
  if (!ls.length) {
    lines.push('The schedule of the student\'s group is not on the site yet.');
    return lines.join('\n');
  }
  lines.push('', `# The schedule of the student's group (${group.is_demo ? 'the demo group, a sample' : `group ${group.code}, ${group.institution}`})`);
  // The room on campus (decision of 17 November 2026). A lesson without a
  // room, among lessons that have one, is on Zoom only (decision of 13
  // December 2026), so each lesson then names its place.
  const rooms = [...new Set(ls.map(l => l.room).filter(Boolean))];
  const mixed = rooms.length > 0 && ls.some(l => !l.room);
  for (const l of ls) {
    const when = l.starts_at ? `${dayLabel(l.starts_at)}, ${timeLabel(l.starts_at)}${l.ends_at ? `–${timeLabel(l.ends_at)}` : ''}` : 'date not set';
    const mods = lessonModules(l);
    lines.push(`- ${w.One} ${l.number}, ${when} [${lessonPhase(l, t)}]: ${lessonTitle(group.programme, l) || 'no content set'}${mods.length ? ` (module${mods.length > 1 ? 's' : ''} ${mods.join(' and ')})` : ''}${mixed ? (l.room ? `, on campus in room ${l.room}` : ', on Zoom only') : ''}`);
  }
  // The Zoom link is for a class that cannot be held on campus (decision of
  // 10 November 2026).
  if (rooms.length) lines.push('', `${w.Many} are on campus, in room ${rooms.join(', ')} (building ${rooms[0].split('-')[0]})${mixed ? ', except those marked on Zoom only' : ''}.`);
  // Only the link of the lessons still ahead: a group whose link changed
  // (the Sunday group on 10 December 2026) must not be given the old one.
  const ahead = ls.filter(l => lessonPhase(l, t) !== 'held');
  const zooms = [...new Set((ahead.length ? ahead : ls.slice(-1)).map(l => l.zoom_url).filter(Boolean))];
  if (zooms.length) lines.push('', `${rooms.length ? '' : `${w.Many} are on campus. `}The Zoom link of the group, for a ${w.one} that moves to Zoom: ${zooms.join(', ')}`);
  const sched = scheduleFile(group.programme);
  if (sched && sched.breaks && !group.is_demo) lines.push('', ...sched.breaks);
  return lines.join('\n');
}
