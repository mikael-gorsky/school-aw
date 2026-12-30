// SQLite database through Node's built-in node:sqlite, so the site needs no
// native packages and installs in the pod without a build step.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { config } from './config.js';

let db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS groups(
  id INTEGER PRIMARY KEY,
  institution TEXT NOT NULL,
  code TEXT NOT NULL,
  programme TEXT NOT NULL,
  is_demo INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  UNIQUE(institution, code, programme)
);
-- The list of permitted addresses. An address carries its group, and the group
-- carries the institution and program (decision of 31 October 2026).
-- There is deliberately no column for an ID number.
CREATE TABLE IF NOT EXISTS permitted(
  email TEXT PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  added_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('student','teacher','demo','sample')),
  group_id INTEGER REFERENCES groups(id),
  registered_at TEXT NOT NULL,
  last_seen TEXT
);
CREATE TABLE IF NOT EXISTS sessions(
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS oauth_states(
  state TEXT PRIMARY KEY,
  intent TEXT NOT NULL,
  created_at TEXT NOT NULL
);
-- A registration link lets students whose addresses the teacher does not have
-- ask to join a group; each request waits until the teacher confirms it
-- (decision of 9 December 2026).
CREATE TABLE IF NOT EXISTS join_links(
  code TEXT PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS join_requests(
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  first_name TEXT,
  last_name TEXT,
  at TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'waiting' CHECK(state IN ('waiting','confirmed','declined')),
  decided_at TEXT,
  emailed INTEGER NOT NULL DEFAULT 0,
  UNIQUE(email, group_id)
);
-- Codes sent by email for sign-in and registration (decision of 13 December
-- 2026); only a keyed hash of each code is kept, and old rows are deleted.
CREATE TABLE IF NOT EXISTS email_codes(
  id INTEGER PRIMARY KEY,
  token TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  first_name TEXT,
  code_hash TEXT NOT NULL,
  created_at TEXT NOT NULL,
  tries INTEGER NOT NULL DEFAULT 0,
  used INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS refused(
  id INTEGER PRIMARY KEY,
  email TEXT NOT NULL,
  at TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS lessons(
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  number INTEGER NOT NULL,
  module INTEGER NOT NULL,
  starts_at TEXT,
  zoom_url TEXT,
  state TEXT NOT NULL DEFAULT 'planned' CHECK(state IN ('planned','live','ended')),
  UNIQUE(group_id, number)
);
CREATE TABLE IF NOT EXISTS items(
  id INTEGER PRIMARY KEY,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  label TEXT NOT NULL,
  question TEXT NOT NULL,
  options TEXT NOT NULL,
  correct TEXT,
  state TEXT NOT NULL DEFAULT 'ready' CHECK(state IN ('ready','open','closed','shown')),
  opened_at TEXT,
  closes_at TEXT
);
CREATE TABLE IF NOT EXISTS answers(
  item_id INTEGER NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  choice TEXT NOT NULL,
  at TEXT NOT NULL,
  PRIMARY KEY(item_id, user_id)
);
-- Ratings and survey answers carry no user id. The voter column is a one-way key
-- made from the user id and a server secret, so that a student can find their own
-- rating and cannot rate twice, while the teacher's pages never show a single
-- rating (decision of 29 October 2026).
CREATE TABLE IF NOT EXISTS lesson_ratings(
  id INTEGER PRIMARY KEY,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  voter TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
  helped TEXT NOT NULL DEFAULT '[]',
  blocked TEXT NOT NULL DEFAULT '[]',
  comment TEXT,
  at TEXT NOT NULL,
  UNIQUE(lesson_id, voter)
);
CREATE TABLE IF NOT EXISTS module_ratings(
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  module INTEGER NOT NULL,
  voter TEXT NOT NULL,
  clarity INTEGER NOT NULL CHECK(clarity BETWEEN 1 AND 5),
  at TEXT NOT NULL,
  UNIQUE(group_id, module, voter)
);
CREATE TABLE IF NOT EXISTS surveys(
  id INTEGER PRIMARY KEY,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  label TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','closed')),
  opened_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS survey_answers(
  id INTEGER PRIMARY KEY,
  survey_id INTEGER NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
  voter TEXT NOT NULL,
  overall INTEGER, clarity INTEGER, pace INTEGER, usefulness INTEGER,
  interest INTEGER, support INTEGER, workload INTEGER, recommend INTEGER,
  at TEXT NOT NULL,
  UNIQUE(survey_id, voter)
);
-- The onboarding questionnaire (decision of 9 December 2026): recorded with
-- the student, since the teacher uses it to analyze progress; the answers as
-- JSON. It goes with the student when the group's data is deleted.
CREATE TABLE IF NOT EXISTS onboarding(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  answers TEXT NOT NULL,
  at TEXT NOT NULL
);
-- Course files for each group (decision of 9 December 2026): an uploaded file
-- kept in DATA_DIR/files, or a link to a file kept elsewhere.
CREATE TABLE IF NOT EXISTS files(
  id INTEGER PRIMARY KEY,
  kind TEXT NOT NULL CHECK(kind IN ('file','link')),
  name TEXT NOT NULL,
  description TEXT,
  stored TEXT, size INTEGER, type TEXT,
  url TEXT,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS file_groups(
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  PRIMARY KEY(file_id, group_id)
);
CREATE TABLE IF NOT EXISTS downloads(
  file_id INTEGER NOT NULL REFERENCES files(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL
);
-- A student's answer to the written task of the test after a session, and
-- the teacher's mark: 'pass', 'fail' or none yet (decision of 10 December 2026).
-- A test reopened for 1 student until a later time, at the teacher's word
-- (owner, 17 December 2026: a student who joined late takes the tests after
-- sessions 1-3).
CREATE TABLE IF NOT EXISTS quiz_extensions(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  closes_at TEXT NOT NULL,
  PRIMARY KEY(user_id, lesson_id, kind)
);
-- A project whose submissions the teacher closed for a group, and the students
-- who got more time (owner, 30 December 2026).
CREATE TABLE IF NOT EXISTS project_closings(
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  closes_at TEXT NOT NULL,
  PRIMARY KEY(group_id, kind)
);
CREATE TABLE IF NOT EXISTS project_extensions(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  closes_at TEXT NOT NULL,
  PRIMARY KEY(user_id, kind)
);
-- Personal OpenRouter keys of students (owner, 23 December 2026). user_id is
-- unique, so a student can never have 2 keys; the teacher's test keys have none.
-- state: creating, created, failed (surely no key) or unclear (maybe a key).
-- mail: sending, sent or failed. key_enc is encrypted (server/studentkeys.js).
CREATE TABLE IF NOT EXISTS student_keys(
  id INTEGER PRIMARY KEY,
  user_id INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  limit_usd REAL NOT NULL,
  state TEXT NOT NULL,
  note TEXT,
  hash TEXT,
  key_enc TEXT,
  created_at TEXT,
  mail TEXT,
  mailed_at TEXT,
  disabled_at TEXT,
  usage REAL,
  usage_at TEXT
);
-- Students who asked the teacher for a key by email. The API keys page has them
-- chosen already; the teacher still confirms.
CREATE TABLE IF NOT EXISTS key_requests(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS written_answers(
  lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  at TEXT NOT NULL,
  mark TEXT CHECK(mark IN ('pass','fail')),
  marked_at TEXT,
  PRIMARY KEY(lesson_id, user_id)
);
-- Every call to an AI model (decision of 10 December 2026): the use, the
-- model, its cost and time, and the student who asked, if one did.
CREATE TABLE IF NOT EXISTS ai_calls(
  id INTEGER PRIMARY KEY,
  use TEXT NOT NULL,
  model TEXT NOT NULL,
  cost REAL NOT NULL DEFAULT 0,
  ms INTEGER,
  ok INTEGER NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS ai_calls_use_at ON ai_calls(use, at);
CREATE TABLE IF NOT EXISTS practice(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  module INTEGER NOT NULL,
  exercise TEXT NOT NULL,
  answer TEXT NOT NULL,
  correct INTEGER,
  at TEXT NOT NULL,
  PRIMARY KEY(user_id, module, exercise)
);
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK(kind IN ('own','tribunal')),
  repo TEXT NOT NULL,
  submitted_at TEXT NOT NULL,
  UNIQUE(user_id, kind)
);
CREATE TABLE IF NOT EXISTS checks(
  id INTEGER PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  at TEXT NOT NULL,
  results TEXT NOT NULL,
  passed INTEGER NOT NULL, warnings INTEGER NOT NULL, failed INTEGER NOT NULL,
  feedback TEXT
);
CREATE TABLE IF NOT EXISTS tutor_usage(
  user_id INTEGER NOT NULL,
  day TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(user_id, day)
);
-- Questions the tutor could not answer from the rules. Stored without the asker.
CREATE TABLE IF NOT EXISTS tutor_passed(
  id INTEGER PRIMARY KEY,
  programme TEXT NOT NULL,
  question TEXT NOT NULL,
  at TEXT NOT NULL,
  answer TEXT,
  handled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS messages(
  id INTEGER PRIMARY KEY,
  name TEXT, email TEXT, topic TEXT,
  body TEXT NOT NULL,
  at TEXT NOT NULL,
  handled INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS agent_log(
  id INTEGER PRIMARY KEY,
  agent TEXT NOT NULL,
  text TEXT NOT NULL,
  at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS demo_visits(
  id INTEGER PRIMARY KEY,
  path TEXT NOT NULL,
  at TEXT NOT NULL
);
`;

export function initDb(file) {
  const target = file || path.join(config.dataDir, 'saw.db');
  if (target !== ':memory:') fs.mkdirSync(path.dirname(target), { recursive: true });
  db = new DatabaseSync(target);
  db.exec('PRAGMA foreign_keys = ON;');
  if (target !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  migrate();
  return db;
}

// Columns added after the first version. CREATE TABLE IF NOT EXISTS does not add
// columns to a table that already exists, so they are added here once.
// Names and the photo come from Google, and the comment is written by the user
// (decision of 31 October 2026).
// Of a student's last name, the site keeps only the first letter, such as "K.",
// so that 2 students with the same first name can be told apart while the site
// holds as little as it can (decision of 20 November 2026).
export function lastInitial(v) {
  const s = String(v ?? '').trim();
  return s ? [...s][0].toUpperCase() + '.' : null;
}

// Last names stored before 20 November 2026 are cut to their first letter, and
// photos copied from Google are deleted; only the teacher keeps both
// (decision of 20 November 2026). Running it again changes nothing.
export function minimizeNames() {
  const cut = (table, where) => {
    for (const r of db.prepare(`SELECT rowid AS id, last_name FROM ${table} WHERE last_name IS NOT NULL AND last_name != '' ${where}`).all()) {
      const short = lastInitial(r.last_name);
      if (short !== r.last_name) db.prepare(`UPDATE ${table} SET last_name = ? WHERE rowid = ?`).run(short, r.id);
    }
  };
  cut('users', "AND role != 'teacher'");
  cut('permitted', '');
  db.exec("DELETE FROM user_photos WHERE user_id NOT IN (SELECT id FROM users WHERE role = 'teacher')");
}

function migrate() {
  // The first, anonymous form of the onboarding answers was replaced on the day
  // it shipped, before any student answered (decision of 9 December 2026).
  db.exec('DROP TABLE IF EXISTS onboarding_answers');
  // Ratings and survey answers are connected to the student who gave them
  // (decision of 9 December 2026). Those given before stay unlinked, since
  // they were given as anonymous. The teacher still sees only totals.
  // Contact us messages may be marked spam (decision of 9 December 2026).
  const msgCols = new Set(db.prepare('PRAGMA table_info(messages)').all().map(c => c.name));
  if (!msgCols.has('spam')) db.exec('ALTER TABLE messages ADD COLUMN spam INTEGER NOT NULL DEFAULT 0');
  // An uploaded file waits unseen by students until the teacher publishes it,
  // while the site writes its description (decision of 10 December 2026).
  // desc_state: 'writing', 'done' or 'failed'; files from before are published.
  const fileCols = new Set(db.prepare('PRAGMA table_info(files)').all().map(c => c.name));
  if (!fileCols.has('published')) db.exec('ALTER TABLE files ADD COLUMN published INTEGER NOT NULL DEFAULT 1');
  if (!fileCols.has('desc_state')) db.exec('ALTER TABLE files ADD COLUMN desc_state TEXT');
  if (!fileCols.has('desc_at')) db.exec('ALTER TABLE files ADD COLUMN desc_at TEXT');
  for (const t of ['lesson_ratings', 'module_ratings', 'survey_answers']) {
    const cols = new Set(db.prepare(`PRAGMA table_info(${t})`).all().map(c => c.name));
    if (!cols.has('user_id')) db.exec(`ALTER TABLE ${t} ADD COLUMN user_id INTEGER REFERENCES users(id) ON DELETE SET NULL`);
  }
  const have = new Set(db.prepare('PRAGMA table_info(users)').all().map(c => c.name));
  for (const col of ['first_name', 'last_name', 'comment']) {
    if (!have.has(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
  }
  // A lesson may cover 2 modules, as the ASE lesson plan does. "module" keeps the
  // first one, and "modules" the full list (decision of 31 October 2026).
  const haveLesson = new Set(db.prepare('PRAGMA table_info(lessons)').all().map(c => c.name));
  if (!haveLesson.has('modules')) db.exec('ALTER TABLE lessons ADD COLUMN modules TEXT');
  // A lesson from the semester schedule has an end time, and may carry a note
  // such as "Tribunal introduction", or no module at all for project work
  // (decision of 1 November 2026).
  // The room comes from the schedule too, so that students find the class on
  // campus (decision of 17 November 2026).
  // The teacher may move the close of a lesson's test after it, e.g. to keep
  // the test after Plaksha session 1 open a day longer (decision of
  // 15 December 2026).
  for (const col of ['ends_at', 'note', 'room', 'after_closes']) {
    if (!haveLesson.has(col)) db.exec(`ALTER TABLE lessons ADD COLUMN ${col} TEXT`);
  }
  // Each lesson has a quiz before it and a quiz after it, and "kind" says which
  // one a question belongs to. Items without a kind are the live exercises of
  // before 9 December 2026, which the site no longer uses.
  // A project may carry the address of the deployed application, as the
  // Plaksha Tribunal does (decision of 9 December 2026).
  const haveProject = new Set(db.prepare('PRAGMA table_info(projects)').all().map(c => c.name));
  if (!haveProject.has('app_url')) db.exec('ALTER TABLE projects ADD COLUMN app_url TEXT');
  const haveItem = new Set(db.prepare('PRAGMA table_info(items)').all().map(c => c.name));
  if (!haveItem.has('kind')) db.exec('ALTER TABLE items ADD COLUMN kind TEXT');
  // A refused sign-in gets a one-time token, so that the same person can then
  // name the address on the list; "claimed" keeps the listed address it
  // replaced (decision of 17 November 2026).
  const haveRefused = new Set(db.prepare('PRAGMA table_info(refused)').all().map(c => c.name));
  for (const col of ['token', 'claimed']) {
    if (!haveRefused.has(col)) db.exec(`ALTER TABLE refused ADD COLUMN ${col} TEXT`);
  }
  // Questions to the helper, counted per person and day for the daily limit.
  db.exec('CREATE TABLE IF NOT EXISTS helper_usage(who TEXT NOT NULL, day TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(who, day))');
  // The teacher may give the English names of students on the list, which the
  // student then sees at registration (decision of 31 October 2026).
  const havePermit = new Set(db.prepare('PRAGMA table_info(permitted)').all().map(c => c.name));
  for (const col of ['first_name', 'last_name']) {
    if (!havePermit.has(col)) db.exec(`ALTER TABLE permitted ADD COLUMN ${col} TEXT`);
  }
  db.exec(`CREATE TABLE IF NOT EXISTS user_photos(
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,
    data BLOB NOT NULL,
    updated_at TEXT NOT NULL
  )`);
  minimizeNames();
  // When the teacher sent the notice that a group's data will be deleted, and
  // when it was (decision of 20 November 2026).
  const haveGroup = new Set(db.prepare('PRAGMA table_info(groups)').all().map(c => c.name));
  for (const col of ['notice_sent_at', 'purged_at']) {
    if (!haveGroup.has(col)) db.exec(`ALTER TABLE groups ADD COLUMN ${col} TEXT`);
  }
}

export function getDb() {
  if (!db) throw new Error('Database is not initialized');
  return db;
}

export const now = () => new Date().toISOString();
export const all = (sql, ...p) => getDb().prepare(sql).all(...p);
export const get = (sql, ...p) => getDb().prepare(sql).get(...p);
export const run = (sql, ...p) => getDb().prepare(sql).run(...p);

export function tx(fn) {
  const d = getDb();
  d.exec('BEGIN');
  try { const r = fn(); d.exec('COMMIT'); return r; }
  catch (e) { d.exec('ROLLBACK'); throw e; }
}

// One-way key for anonymous ratings: the same user and scope always give the
// same key, but the key cannot be turned back into the user id without the secret.
export function voterKey(userId, scope) {
  return crypto.createHmac('sha256', config.sessionSecret).update(`${userId}:${scope}`).digest('hex');
}

export function setting(key, fallback = '') {
  const r = get('SELECT value FROM settings WHERE key = ?', key);
  return r ? r.value : fallback;
}
export function setSetting(key, value) {
  run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
}

export function log(agent, text) {
  run('INSERT INTO agent_log(agent, text, at) VALUES(?, ?, ?)', agent, text, now());
}
