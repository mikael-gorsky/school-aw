# How The Agentic Work website works

The Agentic Work is the website that supports students of Mikael Gorsky's programs before, after and between lessons. A team of named AI agents runs parts of the work, and the teacher directs them and sets every grade.

## Signing in and registering

A student registers once with Google, using the email address they gave their course organizer. The site accepts only addresses on the teacher's list of permitted addresses, and it takes the institution, group and program from that list, so the student never enters them. If the site refuses a Google address, it asks for the address that is on the list; when that address is on a list and nobody has registered with it, the site lets the student in with the Google address from then on. If Google itself shows an error, the student opens the site in Chrome or Safari, not inside the Gmail or WhatsApp app. If the student does not know which address is on the list, or the address is not a Google address, the student writes to the teacher through the Contact us page. The demo login is a sample student for people who want to see the site; everything entered under it is deleted every night.

## The parts of the site

- **My program** is the page a student sees after signing in. It shows the next lesson with its room on campus and its Zoom link, the student's group, the schedule of the group's meetings in Israel time with the room (each marked held, today or coming), the description of the program, what the student will be able to do, the parts of the grade and how work is graded, the curriculum part by part and module by module, the projects and their rules, the course policies, the textbook and reading, and the documents.
- **Test your understanding** (formerly Learn in class) has 2 quizzes for each lesson, taken on the student's own time, never during the lecture. The quiz before the lesson has 3 general questions on what the student already knows; it opens 3 days before the lesson and closes when the lesson starts. The quiz after the lesson has 10 specific questions on what was taught; it opens when the lesson ends and closes 3 days later. The student may change answers until a quiz closes, and then sees the right answers and the score. The quiz before the lesson is never part of any grade; answering the quiz after the lesson may count towards class engagement. In the Plaksha course the quiz before a session opens when the previous session ends. After the lesson the student may also rate it anonymously.
- **Study alone** lists the modules. Each module has a study page with an introduction, the key ideas, the reading in the textbook and practice exercises. Practice answers count towards no grade. The page also has @tutor, which answers questions from the course rules only, and passes a question it cannot answer to the teacher without the student's name.
- **Submit projects** is where the student links the public GitHub repository of each project. @reviewer checks the repository's structure and history: public access, a context file, commits spread over time, clear commit messages, tests, a record of the work with the agent, and a README. It explains every failed check. The check never grades; the teacher grades the work itself.
- **My progress** shows the student's own figures set against the average of the group: quiz questions answered, the quiz score before and after each lesson, practice accuracy, modules studied and projects passing. Only the student sees their own figures.
- **My account** opens from the student's name at the top right. It shows the first name and the first letter of the last name, which the student can correct, the email, institution, group and program, a comment that only the student and the teacher see, Download my data, which gives one file with everything the site keeps about the student, and Sign out.
- **Contact us** sends a message to the teacher, who answers by email.

## The Teaching Assistant

On every page a student sees a round button in the lower right corner, labeled "Teaching Assistant". It opens a chat that answers questions about the site, the course and the textbook, in the language the student writes in. A student may ask 20 questions a day. It does not know who the student is, but it knows today's date and the schedule of the student's group, so it can say what today's class covers and what to read before it.

## The agents

- @proctor runs the lesson quizzes: it opens and closes the quiz before and the quiz after each lesson by the calendar.
- @tutor answers questions about the course rules on Study alone.
- @reviewer checks project repositories on Submit projects.
- @analyst prepares the progress figures and the anonymous lesson ratings.
- @registrar checks every registration against the teacher's list.
- @steward passes messages from the Contact us page to the teacher.

Agents never grade, never add a person to a group and never change a rule on their own. Every decision about a person is the teacher's.

## Privacy

After the first sign-in each student answers an onboarding questionnaire of 16 questions once: what they do besides their studies, their experience in building hosted web applications, the AI coding environments they use (including OpenCode and OpenRouter), and the role they aim for. Until they answer, a card at the top of every page asks for it. Lesson ratings, survey answers and questionnaire answers are anonymous: the teacher sees them only as totals from 5 or more students, and they never affect any grade. The site never asks for an ID number. Questions to the AI services go without the student's name or email address. The full privacy notice is on the site.
