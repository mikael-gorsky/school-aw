# Context for agents working on The Agentic Work

## What this project is

The Agentic Work (theagentic.work; called School of Agentic Work, SAW, until 28 November 2026) is a teaching platform for students enrolled in programs taught by Mikael Gorsky. The first program on it is Agentic software engineering (ASE), taught at Holon Institute of Technology. The platform supports students during live lessons and between them, and it shows potential clients of the teacher how deep this support is.

Mikael Gorsky owns the project and makes every decision about it. You work for him.

## Read these before any work

Read `docs/specification.md` for what the site does and the rules it follows. Read `docs/decisions.md` for what has been decided and why. Open `mockup/index.html` for the agreed design. The mockup is the reference for layout, wording and behavior. Where the specification and the mockup disagree, the specification wins, and you report the difference to the owner. Read `docs/deployment-podway.md` before you run, deploy or store anything: the site runs in the owner's Podway pod. Read `docs/status.md` for what is built, how the code is organized and where the build differs from the specification.

## Rules of the product

Every text on the site addresses the student. Do not write copy aimed at clients, employers or the general public.

A visitor who has not signed in sees every section in a general form: how it works, an example screen that cannot be used, and what signing in adds. Never hide a section behind a lock. After sign-in, the same page shows the student's own data.

A student can register only with an address on the teacher's list of permitted addresses. The institution, group and program come from that list, and the student never enters them.

The demo login is a sample student. It sees only the student side, it can never open a teacher page, and everything entered under it is deleted every night.

The site never asks for, imports or stores an ID number. When it reads a CSV file of students, such as a Moodle export, it reads only 5 columns: first name, last name, email, group and institution. Names may be left out, and then they come from the student's Google account. Every user can change their own name freely on My account.

Lesson ratings and survey answers are stored with the student who gave them (decision of 9 December 2026), but the teacher sees them only as totals from 5 or more students. Ratings never affect any grade. The onboarding questionnaire is recorded with the student, and the teacher sees each student's answers.

Questions to the tutor agent go to the AI service without the student's name or email address.

Agents never grade, never add a person to a group and never change a rule on their own. Every decision about a person waits for the teacher.

## How to write copy

Write in plain English with American spelling (program, practice, behavior, organize), in full sentences with a subject and a verb. Use the plainest word that carries the meaning. Write numbers as digits. Use capital letters only at the start of a sentence or heading and for names and abbreviations. Name things by what a student recognizes, not by how the system is built.

## How to work

Before any major change, or any change that touches several files, describe the options to the owner with examples, and wait for his approval. Small local fixes may go ahead directly.

Make one change per commit, and write a commit message that says what changed and why. Do not write one-word messages such as "fix" or "update".

Write tests for every rule that protects access or privacy: the list of permitted addresses, the separation of the demo login, the threshold of 5 for ratings, and the rule that no ID number is stored.

Where code follows from a decision, write in a comment why it does what it does, and give the date of the decision in `docs/decisions.md`.

At the end of each working session, add the decisions taken in it to `docs/decisions.md`, with their date and reason.

## How the code works

The site runs on Node.js 22.13 or later with no packages: it uses `node:sqlite` for the database, `node:http` for the server and `node:test` for the tests. Keep it free of packages unless the owner agrees to one.

Every route is in `server/app.js`, with the roles allowed on it. Every route under `/teacher` allows only the teacher. The pages are rendered on the server in `server/pages/`, with the markup and class names of the mockup. Every figure that comes from ratings or surveys passes through `server/model.js`, which hides any figure that rests on fewer than 5 answers. Ratings and survey answers carry the student's user id and a one-way voter key; those given before 9 December 2026 carry only the key.

Run `npm test` before each commit. Never set `DEV_LOGIN` in the pod, and never commit a database file, a backup or a `.env` file.
