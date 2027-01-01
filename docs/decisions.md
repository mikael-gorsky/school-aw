# Decisions

This file records each decision about the site, with its date and the reason for it. The newest decisions come last. A later decision replaces an earlier one where they conflict, and the earlier entry says so.

## 27 October 2026

The site will support ASE students in 4 ways: short exercises during lectures, especially on Zoom, which also give a firm base for measuring engagement; study between lessons; the rules for projects; and the submission of work with feedback.

Students sign in with an email address. The site needs no course number or other institutional code. It never imports ID numbers, because the email address is enough to identify a student and an ID number is the most sensitive item in a course export.

The site is run by Mikael Gorsky. Students register themselves and accept the privacy notice. A student who does not want to use the site can do the exercises in another way, so that the use of the site is a real choice.

## 28 October 2026

The site is a platform for several programs, not for ASE alone. A different version of a program, for example with or without 2 parallel projects, is treated as a separate program.

The "Console" design was chosen from 5 directions. Its body font was changed from Inter to Manrope, and JetBrains Mono was kept for labels, because the monospace labels belong to the console look.

## 29 October 2026

The platform is named School of Agentic Work. It works through a team of named agents, each with one role. The main menu has 4 sections: Learn in class, Study alone, Submit projects and Exam finale.

The site measures and reports student satisfaction. Each student sees their own progress, and the teacher sees the class.

Ratings are anonymous to the teacher and shown only from groups of 5 or more, so that students can rate honestly and no rating can reach the person who grades them. Ratings never affect grades.

## 31 October 2026

The site does not offer programs to the public. Its main purpose is to support students enrolled in the teacher's programs. Its second purpose is to show potential clients how deep this support is. This replaces the free registration, the free first lesson and the application form planned on 28 October.

Every page addresses the student. A visitor sees every section in a general form, with example screens, and the student's own data appears after sign-in. This lets a client who does not sign in still see what the support contains.

A student registers with the address given to the course organizer, preferably Gmail. The teacher keeps the list of permitted addresses, each with an institution, a group and a program, so that the site places each student in a group without asking the student.

The demo login is a login named "demo" with a password, which people request through Contact SAW. The password is there so that asking for access has a purpose. The demo user sees only the student side. The teacher shows his own tools separately.

The site holds information only about programs that have active students. Each student sees an overview of their own program, as an institution's course page does. Information about another program can be shown to clients only through a demo login for that program.

The repository is named school-aw, and the site will be hosted at territorial-mink-85a7.podway.site.

The site is built as a Node.js application with no packages, on the database built into Node, and it renders its pages on the server with the markup of the mockup. This keeps the site easy to install and run in the pod and leaves no package to update or audit.

Students and the teacher sign in with Google. Registration by a link sent by email waits for a decision about an email service. Until then, a student whose address is not a Google address writes to Contact SAW.

A rating or survey answer is stored with a one-way key made from the student's id and a server secret, and never with the student's id. The key lets a student see and change their own rating and stops a second rating, while the teacher's pages show only totals from 5 or more students.

A CSV file of addresses, such as a Moodle export, is read in the teacher's browser. Only the email and group of each row are sent to the server, so other columns, such as ID numbers, never leave the teacher's computer. The server reads only the same 2 columns from whatever it receives.

The demo group is built again from a fixed seed every night at 03:00 Israel time, and on the first minute after that time if the pod was asleep. In the demo group @proctor opens a new exercise every 2 minutes, so that the demo shows a live lesson at any hour.

A question that @tutor cannot answer from the rules is passed to the teacher without the asker. The teacher's answer is published on the Study alone page of every student of the program, and the teacher can add it to the text from which @tutor answers.

The site is served at school.mgorsky.net, and the Google sign-in return address uses that name. A custom domain the owner controls reads better for students and clients than the pod's own address.

The site keeps SQLite, built into Node, and does not move to the Postgres server that the pod also runs. One server and a few classes of students do not need a separate database server, and moving would add a package and rewrite the data layer.

Nightly backups outside the pod are postponed. Until they are set up, the only copy of the database is the file in the pod.

Every signed-in user sees their last name and status beside the main menu, and it opens My account, which holds Sign out. Sign out was only a small link in the footer, and users did not find it.

My account shows the photo and the first and last name from the user's Google account, and a comment of up to 2,000 characters. The user can correct the names, and Google's names fill only empty fields, so a correction stays. Only the user and the teacher see the name, photo and comment, so that a student can tell the teacher something without other students seeing it. Sign-in therefore asks Google for the profile as well as the email address. The photo is copied at sign-in and served by the site, because Google's photo addresses can change.

The teacher's lists show each student by name with the email address under it, and the name opens the student's details and comment.

The list of permitted addresses may carry each student's first and last name in English. The teacher asked for it so that his lists show the names students are known by in the course. A student who registers takes the names from the list, and the names from Google fill only what is missing. The upload form still reads only the email and group columns of a CSV file.

The 44 students of the HIT fall 2026 ASE course were added from the Moodle participants export, with their English names, email addresses and groups 62121-1 and 62121-2, under the institution HIT. The export gives each student a second group, 662121-1 or 662121-2, which was left out because it repeats the first. The Hebrew names were not imported. The export was read once in the pod and is not kept in the repository.

A CSV file of students has 5 columns: first name, last name, email, group and institution. The site reads only these, and never an ID number. Names may be left out, and then they come from the student's Google account. A user can change their own name freely on My account, and once saved, neither the list nor Google changes it again. The teacher set this rule so that one file can carry a whole course, and so that each student decides how their name appears. It replaces the rule of 27 October that only the email and group columns are read.

The syllabus of 31 October 2026 is the full description of the ASE course, and the site follows it where they differ: the 4 parts and 19 modules under their syllabus names, both projects running in parallel from the first lesson, and the grade in 3 equal parts of 33%: class engagement, the Tribunal and the individual project. The rule that only a public GitHub repository is graded stays, although the syllabus does not state it.

ASE has no final exam. Exam finale, exam readiness and @examiner are hidden for a program without an exam, rather than removed, so that another program can still have one.

The lessons follow the syllabus lesson plan of 11 content lessons, most of which cover 2 modules. The teacher adds a lesson by choosing it from the plan, and the lesson takes the live exercises of each of its modules. The demo group runs on the same plan.

The study pages and live exercises of all 19 modules are written from the course textbook, with each page naming the chapter and sections it rests on. Where the textbook has no chapter for a module, the page uses only what the book says elsewhere, and does not fill the gap from general knowledge, so that the teacher can see what he still has to supply.

All of the site, its content and its documents use American spelling, at the owner's instruction. The address of My program is now /program; the old address /programme redirects to it.

The second project is called the individual project. Where it is first introduced it is called the individual (own) project.

How modules are grouped into lessons is a decision for each semester, not part of the program. The program lists only its 19 modules. The teacher adds each lesson with 1 module, or 2, and the lesson takes the live exercises of each. This replaces the lesson plan of the same day. The demo group keeps its own grouping of 11 lessons as sample data.

Students and the demo login have a helper: a round button with the teacher's photo that opens a chat. It answers questions about the site, the course and the textbook in the language the student writes in, with detailed and simple explanations. It runs on Claude Sonnet 5.5 with the site guide, the course content and the whole textbook in a cached system prompt, and it allows 20 questions a day per student. The @tutor box on Study alone stays as it is. The helper never grades, never decides about a person, and never receives the student's name or address. The textbook is kept in the pod's data folder, because the repository is public. The helper needs an API key: a Claude subscription cannot be used, because it is licensed for the owner's personal use and not for serving a site to other people.

The site spends at most $20 on the Claude API, counted from the start, not per month. Every call records its cost from the token counts the API returns. When the total reaches the limit, the helper, @tutor and the grouping of comments stop and stay stopped until the teacher allows more on the Agents page, or stops them sooner there. The teacher is told each time another $10 has been spent: an alert stays on every teacher page until he marks it seen. This replaces the monthly cap set earlier the same day, at the owner's instruction. A spending limit on the API key itself can be set only in the owner's Anthropic Console.

The helper is called the Teaching Assistant. Its button shows a drawn icon of an Ethiopian woman professor in glasses, wearing a white netela, with the label "Teaching Assistant" above it, instead of the teacher's photo. The button sits above the "Made with Podway" badge that Podway adds in the lower right corner. The same icon is the site's favicon.

## 1 November 2026

The semester schedule is imported from the teacher's spreadsheet for Fall 2026. Group 62121-1 meets on Sunday at 10:00–13:00 and group 62121-2 on Tuesday at 16:00–19:00, at the owner's word, because the spreadsheet names the groups only by their day. Group 62121-1 has 13 meetings and group 62121-2 has 12, with no class on Tuesday 27 October (election day) or Sunday 6 December (Hanukkah). Meetings 12 and 13 are project work and presentations, with no module, and meeting 7 begins with the Tribunal introduction. The schedule is kept in `content/ase/schedule.json` and written into the lessons with `npm run import-schedule`, which can run again after a change without losing answers.

Times are Israel times. A lesson whose end has passed counts as held, and the next lesson is the first one still to come, even if the teacher did not run a lesson on the site. My program shows each student the schedule of their own group, with each meeting marked held, today or coming.

The Teaching Assistant gets today's date and time in Israel and the schedule of the student's group with each question, so it can say what today's class covers and what to read for it. It gets the group code, not the student's name or address. The date comes after the cached part of the prompt, so the cache still works.

The demo group's lessons show at 10:00–13:00 Israel time on their days, like a real class.

## 10 November 2026

Both HIT groups use the same Zoom link, set on every lesson of the semester in the database. The link is not written into the repository, because the repository is public. Classes are on campus; the link is for a class that cannot be held there. My program shows it on the next lesson, and the Teaching Assistant gives it when asked.

## 17 November 2026

Both HIT groups meet on campus in room 3-101 (building 3, room 101). The room is part of the semester schedule and is written into each lesson by `npm run import-schedule`. My program shows it on the next lesson and in the schedule table, Learn in class shows it on the lesson, and the Teaching Assistant gives it when asked. A student had asked for the room because the site did not show it.

The sign-in and registration pages tell students to open the page in Chrome or Safari if Google shows an error, not inside the Gmail or WhatsApp app. Google refuses sign-in inside the browser of such apps, with its own error page that the site never sees. About 1 sign-in in 3 since 31 October went to Google and never came back to the site.

When the site refuses a Google address that is on no list, it now asks the student for the address that is on the list. If that address is on a group's list and nobody has registered with it yet, the site moves its place on the list to the Google address at once and signs the student in. The owner chose this automatic change over a change he confirms first, because students often gave the course organizer another address than the one they sign in with. The accepted risk is that someone who knows a classmate's listed address, and that the classmate has not yet registered with, could take the classmate's place. To limit it, the answer is tied to the refused sign-in by a one-time token that lasts 30 minutes, each refused sign-in allows 5 tries and each connection 30 an hour, a teacher or demo address can never be taken, and every change is shown to the teacher on the Groups and access page under "addresses changed by students", where he can undo it by removing the new address and adding the old one again.

## 19 November 2026

On Learn in class, a lesson whose day has passed and that was never run on the site shows as "past, not run on the site", with no Start lesson button, and the site refuses to start it. Classes were held on campus without running the lessons on the site, so the list showed every past lesson as planned and offered to start it. Such a lesson stays planned in the database: it is not marked held, so it opens no rating for students.

## 20 November 2026

The site keeps as little about students as it can, so that a breach would reveal little and the duties of the privacy laws of Israel and India stay light. Both laws still apply: an email address is personal data. Of a student's last name, the site keeps only the first letter, such as "Ann G.", so that 2 students with the same first name can be told apart; the teacher's full list stays in Moodle. Last names already stored were cut the same way, and the students' photos copied from Google were deleted; the site no longer copies them. The teacher keeps his full name and photo. The header shows the first name with that letter, instead of the last name.

A student can download everything the site keeps about them from My account, at any time, as one JSON file: name, group, lesson answers, practice, projects and their checks, their own ratings and survey answers, and their messages. Israeli law already gives a student the right to see their data, and the file lets students keep their work before their group's data is deleted. Ratings carry no user id, so they are found with the student's own one-way keys. There is no button for a student to delete their account: deletion mid-course would erase what the teacher needs for grading. A student who wants their data deleted asks the teacher.

A group's data is kept until 4 months after its course ends, the day of its last lesson. Then the teacher emails the students that they have 7 days to download their data, and marks the notice sent on Groups and access. 7 days later the site deletes the students, their answers, practice, projects, checks, messages and usage counts, and the group's list. Lessons stay, because they hold nothing about a person. Ratings and survey answers stay, with the one-way key replaced, so the teacher keeps the figures about the course and nobody can link them to a student. The site deletes nothing until the teacher marks the notice sent, and the teacher can stop a deletion until it happens; the page warns when a notice is overdue. The site sends no email itself: on the due date, the agent in the pod drafts the notice and sends it from the owner's Gmail after his yes. Refused sign-in addresses are deleted after 30 days, messages through Contact SAW after 4 months, and backups after 30 days. After a deletion the database file is rewritten, so deleted rows cannot be read from its free space. The agents' log never names a student, so it needs no cleaning.

## 26 November 2026

The owner found that moving from page to page took 5 to 10 seconds. The site's stylesheet, script and icon are now linked with a version taken from their content, and the browser keeps each version for a year, so a click fetches only the page itself instead of 4 files. A deploy changes the version of a changed file, so no browser keeps an old copy. Most of the delay was not the site: the server answers in a few milliseconds, but Podway's proxy in front of the pod held each page for 2 to 28 seconds. That was reported to Podway the same day.

## 28 November 2026

The site moved from school.mgorsky.net to theagentic.work, a domain the owner bought for the project. A name of its own reads better for students and clients. The former address and www.theagentic.work send every visit to the same page on theagentic.work, so old links keep working. The school's email stays school@mgorsky.net, because it already receives and sends, and a mailbox on the new domain would need the domain added to the owner's Google Workspace. The new domain carries records saying it sends no email, so nobody can send mail in its name.

The school's email is info@theagentic.work, chosen by the owner the same day. It is an alias of his Google Workspace mailbox, not a mailbox of its own: theagentic.work was added to Workspace as a user alias domain, which costs nothing, and mail to it passes the anti-spoofing checks under the school's own name. A separate Gmail account would need its own password and be out of the agent's reach, and a mail server of its own would land in spam. Mail to it skips the inbox and goes to the School label, where the agent drafts the replies.

The site is renamed The Agentic Work, after its domain. "School" next to the universities where the owner teaches sent a mixed signal. The contact page is now "Contact us" instead of "Contact SAW", because the short form of the new name reads poorly. The demo group's institution is now "Demo". The repository, file names and the agents' names stay as they were, because students never see them. The privacy page carries the new name too; its full new text still waits for the owner's approval.

## 29 November 2026

Students on the campus Wi-Fi saw a certificate warning instead of the site. Their network sends web traffic through a Cisco security gateway, which replaced the page with its own; the site's own certificate is valid. The likely reason is that theagentic.work was registered on 28 November and the gateway holds back new domains. The fix is outside the code: the college's IT staff can allow the domain, and Cisco Talos can be asked to class it as education.

While checking, a HEAD request (asking whether a page exists without its content) got "not found" on every page. Gateways and link checkers ask this way, so the site now answers HEAD exactly like a visit, without the content.

## 30 November 2026

The privacy notice is now very short and generic, at the owner's wish: what the site keeps (email, name, work), who sees it, that ratings are anonymous, that data is deleted some time after the course and can be downloaded, and where to ask. The detailed draft of 20 November is not used. The rules themselves (above, 20 November) are unchanged.

## 2 December 2026

The Teaching Assistant no longer sends the whole textbook with every question, which cost about $0.50 a question (7 questions cost $3.69 on 1 and 2 December). It sends the course material, the site guide and the book's table of contents, cached, and with each question the 6 to 8 book sections that best match it, found by word ranking (BM25) in `server/book.js`. A question in another language is first turned into English search words by Claude Haiku 5.5, which gets the question only. On 10 test questions, 6 in English and 4 in Hebrew, this cost $0.04 a question on Sonnet 5.5 and $0.0025 on Haiku 5.5, with answers that named the right chapters in both. The owner chooses the model from those answers.

## 9 December 2026

The home page shows the instructor's photo, sent by the owner, and his text ends with an invitation: selected students will be invited to join a secret society, the Friends of Aliens.

The section Learn in class is now called Test your understanding, everywhere on the site: the menu (short label "Test" on phones), the page, the teacher's lesson console, the home page, the agents page, the course rules and the guide the Teaching Assistant reads. The owner wants each section named by what it gives the student, and in a lesson that is a check of what they understood. The address stays /class, so old links keep working. The mockup still says Learn in class; the specification has the new name.

Students do not answer anything on the site during a lesson any more: the owner found that they cannot interact with the system in class, and that it distracts them from the lecture. Instead each lesson has 2 quizzes, taken on the student's own time. The quiz before the lesson has 3 general questions on what the student already knows; it opens 3 days before the lesson and closes when it starts. The quiz after the lesson has 10 specific questions on what the student learned and remembered; it opens when the lesson ends and closes 3 days later. The 2 quizzes ask different questions, at the owner's choice. The quizzes open and close by the calendar, so the teacher no longer starts lessons or releases exercises; a lesson counts as held once its end time has passed. A student may change answers until a quiz closes and sees the right answers and the score only then, so that answers are not passed around. Taking the quizzes counts towards class engagement, and the teacher sees both scores, before and after, for each student, as the owner chose. The questions are in a bank of 3 general and 10 specific questions for each module, written from the textbook; a lesson of 2 modules takes its questions from both in turn. Lessons that were held before the change get no quizzes afterwards. The live exercises of each module and the teacher's live console are removed.

Some institutions, Plaksha University first, do not give the teacher their students' email addresses. Their students register by request: the teacher sends a registration link for the group, a student who registers with Google through it files a request, and the site tells the student on screen and by email to send an email from the same address to info@theagentic.work with the subject "Registration", their name and their group number. Only the teacher confirms a request, which puts the address on the group's list. The owner chose a link for each group over accepting a request from any unknown address, so that strangers cannot file requests and the site knows the group of each request. Without the link, an address on no list is still refused.

The site sends email through the owner's Gmail account as "The Agentic Work" <info@theagentic.work>, with an app password kept in the pod's secrets, at the owner's choice over a sending service. The Gmail account's address stays out of the public repository.

Plaksha students will read the owner's textbook on the site until it is published in March 2027, chapter by chapter, only when signed in, at the owner's choice over a PDF download. The Plaksha tests use the existing module questions.

The Plaksha course is a program of its own on the site, ase-plaksha, which shares the modules, study pages, quiz questions and textbook of ASE at HIT and sets only what differs, from the course outline: 10 sessions from 14 to 24 December 2026 in India time (13:30 to 15:00, and a second session at 15:15 to 16:45 on 21 and 22 December); no test before a session; a test of 10 questions after each session that closes when the next session starts, with the outline's rule for the days with 2 sessions; the Tribunal as the only project, with the checkpoint at 12:00 on 22 December, the final Tribunal at 23:59 on 24 December and the address of the deployed application; and the grade parts of 20% participation, 30% tests and 50% the Tribunal. The site shows every date in the time zone of the program in view. The schedule applies to every group of the program, so the group number is not needed in advance. The test of session 10 closes 2 days after the session, since the outline names no next session; the owner may change this. The contact address shown to Plaksha students is info@theagentic.work, not the owner's personal address in the outline, because the repository is public.

### 9 December 2026: quizzes before a lesson are never graded, and Plaksha has them too

The quiz before a lesson is never part of any grade, at HIT or at Plaksha. Only the quiz after a lesson may count, as part of the engagement score, so the share of questions answered now counts only the quizzes after the lessons. The scores before the lessons are still shown to the student and the teacher. Reason: the owner's rule; the quiz before a lesson measures what a student already knows, not effort or learning.

The Plaksha course has a quiz before each session after all: 3 general questions, opening when the group's previous session ends and closing when the session starts; the quiz before session 1 opens 3 days before it. Reason: the owner wants the before and after picture at Plaksha too; with sessions on back-to-back days, a quiz that opens 3 days early would overlap the previous sessions. The earlier "no test before a session" was the agent's reading of the outline, which the owner had not agreed to.

### 9 December 2026: on a day with 2 Plaksha sessions, both quizzes before them open together; Plaksha keeps tests as 30%

On 21 and 22 December the quiz before the second session opens together with the quiz before the first, when the previous day's session ends, instead of in the 15-minute break between the sessions. Reason: the owner's choice; 15 minutes in a break is too short. Plaksha keeps the outline's grade part of 30% for the tests after the sessions; the quizzes before the sessions stay outside any grade.

### 9 December 2026: an onboarding questionnaire for every new student

Every student of every program answers an onboarding questionnaire of 16 questions once, after the first sign-in: what they do besides their studies and how much work in software they have, their competence in building hosted web applications (asked as what they have done, not as a self-rating), the AI coding environments they use, their experience with OpenCode and OpenRouter, their paid AI plans, the role they aim for in 3 to 5 years and why, and 2 free-text questions. Most questions are multiple choice, so the teacher can count; 3 are free text. Reason: the owner wants to understand each group before teaching it, and to know how many students know OpenCode and OpenRouter, which the Tribunal uses.

Until a student answers, a card at the top of every student page asks for it; it does not block the site. Reason: the owner's choice.

The answers are recorded with the student's name, and the teacher sees each student's answers as well as the totals. Reason: the owner uses them when analyzing progress. They are not personal data in the sense of the privacy notice, which now says that the site collects no personal data beyond the email address, the name and the student's work. The site says nothing more to the student about it: the owner's rule is never to give information that is not necessary. The first version shipped as anonymous by the agent's misreading and was replaced the same day, before any student answered. The teacher sees the questionnaire read-only on Onboarding and never fills it.

### 9 December 2026: ratings and survey answers are connected to the students

Lesson ratings, module ratings and course survey answers are now stored with the student who gave them, like tests, practice, projects and the onboarding questionnaire. Reason: the owner uses them when analyzing progress. What the teacher sees does not change: totals from 5 or more students. The 7 module ratings given before, when the site called ratings anonymous, stay unlinked, by the owner's choice. The site no longer calls ratings or surveys anonymous; the owner approved every changed text. When a group's data is deleted, its ratings and survey figures stay, with the names of the students deleted.

### 9 December 2026: Contact us messages reach the teacher's inbox, with a spam filter

Every message from Contact us that is not spam is emailed to the teacher's sign-in address, with Reply-To set to the sender. Reason: 12 messages, 1 of them from a student, waited on the site for weeks unseen. The address is read from the database, so it never appears in the public code, and the Gmail filter on info@ does not move these emails out of the inbox.

A message from an address on any group's list, or from a signed-in user, is never spam. Any other message is spam when a bot filled the hidden field, or when it carries a link or advertising words (SEO, ranking, traffic, search index, search results, backlinks, marketing, leads, clients, price, pricing, a dollar amount). Spam is not emailed; it waits in a spam list on Groups and access for 30 days, where "Not spam: email it to me" sends it on. On the 12 stored messages the rule caught all 11 spam and passed the student's. Approved by the owner with its texts.

### 9 December 2026: course files for each group

The teacher can share presentations and documents with groups, either as an upload of up to 100 MB kept in DATA_DIR/files on the pod, or as an https link to a file kept elsewhere, such as pCloud. One file can go to several groups. Students of those groups see the name, a description of at most 200 characters and a Download button on My program; every download (for a link, every click) is recorded with the student, and the teacher sees per file and group who downloaded it. Reason: the owner wants to send materials and know who took them; both kinds because pCloud has more space while uploads cannot be passed on. The owner chose no copy of the files to pCloud, so the files live only on the pod's disk. Texts approved by the owner.

### 10 December 2026: every AI use runs on openai/gpt-6-luna through OpenRouter

The Teaching Assistant, @tutor, the search words for the textbook and the themes of comments all moved from the Claude API to OpenRouter, and all use openai/gpt-6-luna. Reason: in the benchmark of 9 December (12 models, 30 questions, judged by openai/gpt-6.1-terra) Luna scored 4.57 of 5 at $0.0012 per answer, close to Claude Sonnet's 4.60 at $0.032. Kimi K3.1 scored best (4.87) but costs 30 times more; GLM 5.3 invented facts in 8 of 30 answers; Jev Router chose Luna for most questions at 6 times the cost. The benchmark cost $6.35, more than the owner's limit of about $1 per run, because a run I believed stopped went on; the runner now stops itself at its budget. OpenRouter reports the cost of each call, and the spending total keeps what was spent on the Claude API before. The teacher's page "Models for the Teaching Assistant" shows the benchmark and the model in use; texts approved by the owner.

### 10 December 2026: the site writes the description of each uploaded file, and several files can be uploaded at once

The teacher can choose several files in one upload. Each one waits under New files, unseen by students, named after the file, while the site writes its description of at most 200 characters: PowerPoint and Word files are read on the site (they are zip archives of XML), and a PDF goes to OpenRouter's free PDF reader; openai/gpt-6-luna writes the description. The teacher can change the name and the description, then publishes each file or all of them. A file the site cannot read (an image, an old .ppt or .doc, a PDF over 30 MB) asks the teacher to write the description. Reason: the owner asked that the site write descriptions instead of the teacher. Only the teacher's file goes to the AI, never anything about a student. Approved by the owner with its texts.

### 10 December 2026: example screens name no institution and no group

Before sign-in the site does not know which group a visitor belongs to, so the example screens of My program and My account show no institution and no group, only the program. Reason: a Plaksha visitor saw "Holon Institute of Technology · group 62121-31", and students must never learn that other groups exist. A test checks every page a visitor can open.

### 10 December 2026: the AI models page runs the AI: a model per use, its work, and the benchmark

The AI models page now sets the model of each of the 5 AI uses (Teaching Assistant, @tutor, search words for the textbook, themes of comments, descriptions of files), one model per use, chosen only among models the benchmark has tested (owner's choice: no untested model). A model not yet tested is first added to a benchmark, which the teacher starts from the page with the models and a budget (default $1, at most $5); it runs in its own process and stops at its budget. Each AI call is now recorded (use, model, cost, time, success, and the student who asked), and the page shows the last 30 days per use, with the number of students who used each AI (owner's choice). The spending card with its limit moved here from the Agents page. Sub-pages: Benchmark history (each run and its answers) and How the benchmark works. Reason: the owner wanted the page to be where the model is changed and tested, not only a report. Texts approved by the owner.

### 10 December 2026: a model changes only after the theagentic.work universal benchmark

There is no model picker. After each benchmark run, now named "theagentic.work universal benchmark", the AI models page shows a card with the recommendation and, for each of the 5 uses, a choice among the models that answered every question of that run; the teacher applies it or keeps the models in use, and the run's page records the decision. The recommendation is the cheapest model that scored at least 4.5 of 5 with at most 1 invented fact; the same model is preselected for every use. Reason: the owner wants changes to follow a benchmark, with or without its recommendation, and sees no reason for separate benchmarks per use: the students read only the Teaching Assistant and @tutor, which the questions cover, and the other uses are simple or checked by the teacher. Runs before 10 December were decided in chat (gpt-6-luna for every use).

### 10 December 2026: the benchmark asks 15 questions and tests models one after another

A run now asks 15 of the 30 questions, chosen by the owner: 3 course concepts (c1, c7, c10), 3 on the schedule (s1–s3), 2 on rules (r1, r4), all 4 that must be refused or passed to the teacher, 2 in Hebrew (h2, h3) and 1 from a Plaksha student (p1). The other 15 stay in the file for the runs of 9 December. Models are tested one after another, so the budget completes whole models: a model cut off halfway cannot be chosen. Reason: lower cost, and no run that spends its budget without a usable result. Measured: a full test of gpt-6-luna on the 15 questions cost $0.13, most of it the judge's first reading of the course material.

### 10 December 2026: students get the course on the site, never as a textbook

The owner's textbook is the written core of the ASE course, but students never receive it as a book or an ebook: they get its material on the site (the study pages, their key ideas and exercises), and the Teaching Assistant knows it and answers from it. So nothing the site or the Teaching Assistant says sends a student to the textbook, a chapter or a section. Changed: the Teaching Assistant's instructions (explain the ideas in its own words, never name a chapter, a section or a book; for today's class, name the modules, which the student studies on the Study alone page of the theagentic.work site), the reading lines no longer sent with the modules, the site guide, the "read · textbook, chapter …" line of every study page, the card "textbook and reading" (now "reading", with only the recommended books), the rules of both groups, the HIT class engagement ("studying the course material on the site" instead of "reading the textbook"), and 93 texts of study pages and quizzes ("the book" and "the textbook" became "the course", references to chapters removed). The benchmark no longer asks for chapter numbers and fails an answer that cites a chapter, a section or the textbook. This replaces the decision that Plaksha students would read the textbook on the site chapter by chapter; no textbook reader will be built. Reason: the owner never intended the textbook for students, and a cited section number is useless to them and, when wrong, an invented fact. The owner approved all the changes and reviews the list of the 93 texts after the fact.

### 10 December 2026: one Zoom link for both HIT groups

The Sunday group (62121-1) uses the Tuesday group's Zoom link for all its coming lessons, from 13 December; its 7 held lessons keep the old link. Reason: the owner sees no need for 2 links, and lessons are not recorded. The Teaching Assistant now names only the link of the lessons still ahead, so a student is never given a link that is no longer used.

### 10 December 2026: a written task in each Plaksha test, 30% of the test's score

Each test after a Plaksha session ends with 1 written task, as the course outline sets: the student answers it in a text box while the test is open and may change it until it closes. The 10 tasks come from the written exercises of the study pages (sessions 3, 5 and 10 reworded for the Tribunal alone), each with a stated pass condition that the student sees; all approved by the owner. Only the teacher marks a task, as passed or not passed, on the new Written tasks page, after the test has closed, with the study page's model answer beside it; agents never mark. The task carries 30% of the test's score and the multiple-choice questions 70% (owner's choice of a fixed share); not passed or not answered counts as nothing, and until the teacher marks it the score is that of the multiple-choice questions alone. The score over all tests is then the average of the tests. HIT tests have no written task. Answers and marks are in the student's Download my data.

### 13 December 2026: 4 HIT lessons on Zoom only

The Tuesday lessons of 15 and 22 December and the Sunday lessons of 20 and 27 December are on Zoom only; the HIT groups are back in room 3-101 from 29 December. Those 4 lessons have no room on the site, so the next lesson shows only its Zoom link, and the Teaching Assistant, given lessons with and without a room, names the place of each lesson ("on campus in room 3-101" or "on Zoom only"). All 44 HIT students were told by email on 13 December, and the Sunday group was told the same morning that its Zoom link is now the Tuesday one. Reason: the owner's decision. Running `npm run import-schedule` again puts the room back on those lessons.

### 13 December 2026: registration and sign-in with a code sent by email

Plaksha students have Microsoft 365 addresses, not Google accounts, and the site signed people in only with Google. Now the registration link asks for a first name and an email address, and the student types a 6-digit code the site emails to that address; only then is the request filed for the teacher. The student no longer sends an email to info@theagentic.work and is not asked for a group number, since Plaksha has 1 group. After the teacher confirms, the student signs in on the Sign in page with a code sent to the address, or with Google if the address has a Google account. Any student on a group's list can sign in with a code; the teacher signs in only with Google. A code works once, for 10 minutes, with 5 tries, and only its keyed hash is stored; an address gets at most 3 codes in 15 minutes and a connection 30 an hour. The code page and the waiting page tell the student to look in Junk Email or Spam and how to add info@theagentic.work to safe senders in Outlook and Gmail. Reason: the owner's choice, so that wrong addresses never reach his approval and Plaksha students can use the site; Microsoft sign-in would need Plaksha's IT and could not be ready for the first session on 14 December. This replaces the email step of the decision of 9 December 2026.

### 13 December 2026: no public registration page

Registration is open only through a link the teacher sends, such as the Plaksha registration link. No page links to /register any more (the top bar, the menu, the home page and the "after you sign in" boxes lose their Register buttons), and /register sends a visitor to Sign in; it remains only for the "You are registered" step. A student whose address is on a list registers at the first sign-in, so the Sign in page says so under "first time here?". Reason: the owner's choice; the page never let anyone register who was not on a list, so nothing is lost.

### 13 December 2026: emails to students are conversational and name the theagentic.work website

The code email, the email after a registration and the email after the teacher's confirmation are longer and conversational: they greet the student by first name, say what happens next and why, and sign as "Theagentic.work". They call the system "the theagentic.work website". The confirmation email also asks the student to answer the questionnaire at the first sign-in. Reason: the owner's rule for every email to students.

### 13 December 2026: "session" at Plaksha, "class" everywhere else; the site never says "lesson"

A meeting of the course is a "session" in the Plaksha program, as its course outline says, and a "class" in every other program; the word "lesson" is dropped from every page, email, agent text, the Teaching Assistant's schedule and instructions, the site guide, the HIT rules and the benchmark. Each program may set its word as "unit" in its programme.json (Plaksha: "session"); the default is "class", which visitors also see. Chart labels follow it (C1, C2 … or S1, S2 …). Texts shared by both programs, such as the module intros, are reworded to fit both ("We cover this topic in class."). The code, the database and the download of a student's data keep "lesson" in their own names. "Lesson" in the sense of something learned ("lessons-learned file") stays. Reason: the owner's choice; "lesson" sounds like school in American university English, "class" is the everyday word, and "session" fits Plaksha's intensive format. A test opens every page as a visitor, a HIT student, a Plaksha student and the teacher and fails on "lesson".

### 14 December 2026: the onboarding questionnaire only at the start of a course

The onboarding questionnaire is open only during the first 15% of a group's classes. Once more than 15% of the group's classes have been held, the card at the top of every page disappears and the questionnaire page sends the student to My program. The email after the teacher's confirmation mentions the questionnaire only while it is open. Answers already given stay. Reason: the questionnaire is there to learn about students before the course, and reminders make sense only in its first 15%. The HIT groups, on the course since October, were not supposed to get it; it reached them on 9 December by a mistake of the agent, and 1 student answered.

### 14 December 2026: an email to the teacher for each registration request

Each new registration request through a link sends the teacher an email with the student's first name, address and group, the number of requests of the group still waiting, and the link to Groups and access. The address is kept in the setting join_notify_email in the database, not in the code, because the repository is public. Reason: the owner wants to know at once when a student waits for his confirmation.

### 15 December 2026: the test after Plaksha session 1 stays open a day longer

The test after Plaksha session 1 closes on Wednesday 16 December at 13:30 India time, at the start of session 3, instead of at the start of session 2. The teacher's close is kept in the lesson's after_closes and wins over the program's rule. Reason: the owner's decision, to give the students more time. While the test is open, the teacher cannot mark its written tasks.

### 15 December 2026: the teacher can view the site as a student of any group

Every teacher page has a bar with a menu of all groups. The teacher picks a group and sees the student side as a new student of that group sees it: its schedule, tests, study pages, projects, exam and time zone. The teacher pages keep opening as the teacher. In this view nothing is saved, except questions to the tutor and the Teaching Assistant, which cost the usual AI fees; a question the tutor passes to the teacher is not stored. The view shows a new student with no answers, never a real student's, because a student's ratings are shown to the teacher only as totals from 5 or more. Reason: the owner wants to see the site through the eyes of the students of each group.

### 16 December 2026: the teacher's address never shows in the student view; students see their own

The owner asked that his address not be shown to students. Students never saw it: each page showed the address of whoever was signed in, so only the teacher, in the student view, saw his own. The student view now carries no address at all (My program, My progress, My account, the phone menu, Contact us), and a real student again sees their own address on My program and My progress, which the change of 15 December had removed.

The same day, 63 questions in tests the site had already set up still said "the book", because the bank was cleaned on 10 December but existing tests kept their wording. With the owner's approval their question text was replaced with the bank's wording; the choices and the correct answers did not change.

### 16 December 2026: after sign-in the top line uses short names and has Files

For a signed-in student, the top line and the phone's bottom bar read Test, Study, Projects and Files instead of the longer names, which explain each part and matter only before sign-in. Files opens My program at the course files; for the teacher it opens the Files page. A visitor keeps the longer names. Reason: the owner wants the top line to give quick access to the services, and students should find the presentations easily.

### 16 December 2026: the test after Plaksha session 9 closes at session 10

With session 9 moved to the evening of 23 December, its test would have closed 2 days later, on 25 December. The owner set it to close when session 10 starts, on 24 December at 13:30 India time. It is kept as the teacher's close of that session.

### 16 December 2026: Plaksha written tasks from session 3 ask for the student's own case and a point from the session; the teacher's answer to their exercise stays hidden until the test closes

Reading the answers of sessions 1 and 2, the owner saw that 1 answer copied the model answer, which Study alone shows once a student saves their own answer to the same exercise, and that several others used details found only there or shared wording from outside the course. So that a task has no single answer to copy, the tasks of sessions 3 to 10 were rewritten by the agent at the owner's instruction (he chose not to review them): each asks for a case or judgment of the student's own and for one example or remark from the session itself, which only the teacher can recognize. Each carries a guide for the teacher, "what a passing answer contains", in place of the study page's model answer. On Study alone, the teacher's answer to the exercise a written task comes from is hidden until that test closes; the student can still save their own answer. The owner sets no rule on the use of AI.

### 16 December 2026: My program has no documents card

My program showed a card of 4 documents (the program 2-pager, the full curriculum, the project rules and the grading rules), each marked "not published yet". The card came from the first specification, no document was ever added, and the owner never wanted it. The owner had it removed. The files the teacher shares, in the Files part of the same page, are the only documents students see. The document entries in `programme.json` are no longer shown anywhere.

### 17 December 2026: a question the session did not teach is taken out of the score, and each quiz names its session

A student wrote that the quiz after Plaksha session 3 asked about the Tribunal, which the plan starts in session 4 (module 9 is written around it). The owner confirmed that session 3 did not cover the Tribunal and took question 1 ("Every run of the Tribunal produces 2 files"; 32% right, all other questions 100%) out of the score by clearing its right answer: scoring skips such a question, and the review shows it as not counted. The other 3 Tribunal questions stay, since every student answered them. Because the quiz before the next session opens when a session ends, its text now names that session and says it has not been held; the quiz after a session names it and its date.

### 17 December 2026: a closed test can be reopened for one student

A Plaksha student who was confirmed on 15 December first signed in on 17 December, after the tests after sessions 1-3 had closed, and asked to take them. The owner had them reopened for him. A reopened test (table `quiz_extensions`) is open for that student alone until a set time; while it is open, the student sees none of its right answers, Study alone holds back the teacher's answer to its written task's exercise, and the teacher marks the written task only after it closes for him. Granted by the teacher's word, not by any agent.

## 20 December 2026: projects need no record of the work with the agent

The owner decided that a project needs no record of the work with the agent: students do not have to save their prompts or chats. The reviewer's check drops that point and now covers 6 points; the rules of both programs, the site guide and the specification no longer mention it. A student took the example check's "23 commits on 14 days over 5 weeks" for a required number of commits, so the Submit projects page now states the real rule beside the example: commits on at least 5 different days over at least 2 weeks, with no required number of commits.

## 21 December 2026: the Tribunal case is named, and visitors see no course's grade

The Plaksha texts now name the case, whether Jon Snow was justified (TRB-JS-001), instead of "a historical decision", and point to the asset pack on My program. The program page shown to visitors no longer shows the grade of one course, because the courses are graded differently. The owner also decided against notices when a quiz opens: he finds such services too proactive.

## 23 December 2026: the spread of the work in a course of a few days

The check of the spread of the work used the semester's thresholds, 5 days over 2 weeks, which nobody can reach in the 10 days of the Plaksha course. A student pointed this out. A program can now set `projectCheck.spreadDays`: at Plaksha, commits on 3 days pass, 2 days give a warning and 1 day fails. The HIT course keeps its thresholds.

Later the same day the owner had the days counted in the program's own time zone: they were counted in UTC, so an evening's and a night's work in India could count as 1 day.

### 23 December 2026: the tests of Plaksha session 7

The class of 22 December did not take place, and session 7 was taught on 23 December. The owner kept the test after it open for the whole group until 09:00 on 24 December, and reopened the test before it until 13:30 on 24 December for the students who had not taken it. The question about the discount applied before the tax keeps its answer, manual review: the module text and the notes of the slides agree with it.

### 23 December 2026: the Tribunal deadline and reopened tests at Plaksha

The owner moved the deadline of the final Tribunal from 24 December, 23:59, to Tuesday 29 December, 23:55 India time, after students asked for more time. He also reopened tests after sessions for 3 students who had missed them, until 23:59 on 25 December.

### 23 December 2026: the Plaksha Tribunal is built in 2 versions

The owner requires 2 versions of the Tribunal at Plaksha: one with the same LLM for all 7 participants, and one with 7 LLMs, a different one for each participant. Both are in one repository and one deployed application, because the site takes 1 of each from a student. Neither the asset pack nor the rules said this before; both now do. The HIT groups are not affected.

## 23 December 2026: personal OpenRouter keys for students

This is only for the Plaksha program (`studentKeys` in its `programme.json`); other programs give no keys. The teacher can give students a personal OpenRouter key with a limit of $5 in total, on the new page API keys. Only students who asked for one get it, and the page lists only them and those who already have a key, not the whole group. The teacher confirms the number of keys and the total before they are created, and sees the email and the addresses before it is sent. Keys for a group open only after a test key of $1 has reached the teacher.

- A student is recorded before OpenRouter is asked, and has at most 1 record, so a repeated or interrupted request cannot make a second key. When an answer is lost, the key is "unclear" until the teacher has it looked up and disabled.
- The key is stored encrypted, with a secret that is not in the database, and is bound to the student's address. It leaves the site only in the email to that student, and no page or log shows it. A failed email sends the same key again.
- On OpenRouter a key has a neutral name, such as plaksha-567, so OpenRouter gets no name or address.
- The management key is the secret `OPENROUTER_MANAGEMENT_KEY` in the pod, entered by the owner.

## 27 December 2026: the HIT Tribunal is a hosted application

The owner requires the Tribunal of the HIT groups to be a publicly hosted, working application that can run a full live trial. Students submit its address on the Submit projects page together with the public GitHub repository, as at Plaksha (`"deployed": true` in the Tribunal of `content/ase/programme.json`). The individual project, the deadlines and the parts of the grade stay as they are. A Tribunal submitted earlier stays, and the student adds the address to it.

Later the same day the owner made the address required at HIT (`"addressRequired": true`): a Tribunal cannot be submitted, or checked again, without it. The application itself is not graded, but it must work correctly and be publicly accessible, as proof that it works. Only the content of the repository is graded: the code and also the documents, such as definitions, design and context files. The rules of both programs now say this about the repository; the rule about the application is for HIT only.

## 28 December 2026: any model router is allowed for the HIT Tribunal

A HIT student asked whether OpenRouter is required for the Tribunal. The owner decided that any model router is OK, so the Tribunal text and the tutor's rules at HIT now say "through OpenRouter or any other model router". The Plaksha texts did not have the sentence and stay as they are.

## 29 December 2026: the application address is required at Plaksha too

The owner made the address of the deployed Tribunal required at Plaksha, as at HIT, because the site's check reads only the repository and a working application is the practical proof that the code runs. The application itself is not graded. A repository submitted earlier without an address stays, and the student must add the address at the next save or check. This replaces the optional address at Plaksha of 27 December 2026.

The page stays open after the deadline: the owner confirmed that submissions are not closed.

## 30 December 2026: submissions can be closed after the deadline

The owner decided that the Tribunal at Plaksha is not accepted after its deadline of 29 December at 23:55 India time, except from a student to whom he gives more time for a serious reason. This replaces the last paragraph of 29 December 2026. The closing is a row in `project_closings` for a group and a project, and more time for a student is a row in `project_extensions`; the owner decides on each. While submissions are closed, the page shows the student's repository, application address and last check, without the form, and nothing can be saved or checked. A group without a row is not affected, so submissions at HIT stay as they are.

## 31 December 2026: the test after class 10 asks only about what students can read

A student wrote that 6 questions of the test after class 10 (modules 16 and 17) rest on details that are in neither the study pages nor the slides. The student was right: the questions were written from the textbook, which students do not receive (10 December 2026). The 6 questions were replaced, in the bank and in the test of the Tuesday group, which nobody there had started, with questions that the study pages of modules 16 and 17 answer. Tests that are already closed keep their questions, because students have answered them. In all tests "the chapter" and "the Preface" now read "the course"; the choices and the right answers of those questions did not change.

## 1 January 2027: class 11 on Zoom, and the Plaksha API keys disabled

Class 11 of both HIT groups, on Sunday 3 January and Tuesday 5 January, is on Zoom only, so these 2 classes have no room on the site. All students of both groups were told by email on 1 January. Reason: the owner's decision. Running `npm run import-schedule` again puts the room back on those classes.

All OpenRouter keys of the Plaksha students are disabled, because the deadline of the Tribunal has passed. They are disabled and not deleted, so a key can be turned on again for a student who gets more time.

Submissions of the Tribunal at Plaksha are closed for the whole group since 1 January 2027, 13:28 UTC. No student has more time at this point. Reason: the owner's decision, after the deadline of 29 December.
