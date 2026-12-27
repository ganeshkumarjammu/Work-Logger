# Yukti (Obsidian plugin)

A kanban board and project view over every checkbox in your vault. Notes stay the source of truth: moving a card rewrites the checkbox in the note.

## Install in any vault

1. Copy `main.js`, `manifest.json`, `styles.css` into `<vault>/.obsidian/plugins/yukti/` (or unzip `yukti-<version>.zip` there).
2. Obsidian → Settings → Community plugins → enable **Yukti**.
3. Settings → Yukti: set your **Projects folder** and **Ignore these folders** (templates, archive).

## Syntax

| Write | Status |
| --- | --- |
| `- [ ]` | Open |
| `- [!]` | Do now |
| `- [/]` | In progress |
| `- [x]` | Done |
| `- [?]` | Someday, or your own list with `[list:: Name]` |
| `- [-]` | Cancelled |
| `- [>]` | Carried to another day (ignored) |

Fields (Dataview or Tasks-emoji style, both read): `[priority:: high|medium|low]` or ⏫🔼🔽, `[due:: YYYY-MM-DD]` or 📅, `[est:: 1h30m]`, `[project:: [[Note]]]`.

- **Subtasks:** indented checkboxes under a task.
- **Task notes:** frontmatter `type: task` or the task tag. Reads `status`, `priority`, `due`, `timeEstimate`/`est`, `project`/`projects`, so it works with TaskNotes files too.
- **Projects:** each sub-folder (or note) of the projects folder, plus any note with `type: project`.

## What's new in 2.5.0

- **Find out what works for you, one try at a time.** Your answer to *What will help me next time?* now goes under **Try next** in the routine's note, and you see it when you start.
- **Did it help?** When you stop, Yukti shows what you tried. *Yes* moves it to **What works**, *No* moves it to **What doesn't work**. You can leave it out, and it's asked again next time.
- A new routine's note has four parts: *Try next*, *How to do it*, *What works*, *What doesn't work*. A routine you already have gets the three lists the first time you answer. Nothing in it is removed.

## What's new in 2.4.1

- **Smaller windows on a phone.** The title is on the same row as the ✕, and the empty space between the boxes is cut.
- *No reminder* is now *Off*, so the reminder choices take fewer rows.

## What's new in 2.4.0

- **One look for every line in the daily note:** the time first, then how long, then what: `- 11:20-12:05 · 45m · **[[Goals]]**: Step 1`, `- 06:30 · ✓ 10m · **[[Exercise]]**`, `- 15:10 · ✓ finished · **[[Pay rent]]**`. Day Logger 2.9 writes the same way.
- Older lines stay as they are. If you correct one in Yukti, it's found and written in the new form.
- Your totals don't change: they never came from these lines.

## What's new in 2.3.3

- **Phone: windows stay above the keyboard,** are smaller, and keep their button in sight while you type.

## What's new in 2.3.2

- **A routine starts with no reminder.** You can still pick one each time you start, or change the usual choice in Settings → *Remind me during a routine every … minutes*. Tasks keep their own reminder.

## What's new in 2.3.1

- **Every routine helps you get better, with one question.** After each time Yukti asks *What will help me next time?* Your answer is the first thing you see when you start again. It's optional.
- A new routine's note has three lines to fill in when you like: when it goes well, what usually stops you, and how you'd teach a beginner. To use your own instead: Settings → *Yukti's own notes* → *Template for a new routine*.
- Stopping a routine's timer asks for less: that question, and a note if you want one.

## What's new in 2.1.1

- A new routine starts at **5 minutes** each time, not 15. Routines you already have keep their length.

## What's new in 2.1.0

- **Routines without a fixed day.** Under *How often?* there are two new choices, for things like a game you play when you can:
  - *A number of times, on any days*: say `2 times a week` or `3 times a month`. The row shows `1 of 3 this month`. Only a week or month that ends short counts as missed. The part-week or part-month you start in never does.
  - *No particular day, just count it*: tick it whenever you do it. Nothing is ever missed.
- In a routine's note the plan reads `twice a week`, `3 times a month` or `any day`, and can be changed there by hand.

## What's new in 2.0.0

- **New name: Yukti** (Sanskrit: skilful reasoning, the right way to do a thing). It was called Task Hub until 1.31, but another Obsidian plugin already has that name. Below, *Yukti* is used for the older versions too.
- The folder and id are now `yukti`. Your settings are taken over at the first start. Switch *Yukti* on once in Settings → Community plugins, and choose any hotkeys of your own again.
- Blocks named `task-hub-day`, `task-hub-time` and `task-hub-year` in old notes go on working.

## What's new in 1.31.0

- **Fewer sync conflicts.** The settings file (`data.json`) now changes only when you change a setting. Check-in points, closed sections and the calendar's layout are remembered on each device instead, so two devices no longer keep changing the same file.
- Settings that arrive by sync while Obsidian is open are used right away.

## What's new in 1.30.0

- **Phone: one button at the top of a note, not four.** Tap it for a menu with Yukti, Focus and, if you use it, Day Logger. Tap beside the menu to close it. *Hide this button* takes it away; Settings → Yukti → *Running task on screen* brings it back.

## What's new in 1.29.1

- **Fixed: a timer stopped on the phone went on running on the computer.** The running timer was kept in the settings file, which Git and other sync tools copy. It now stays on the device that started it, and still survives a restart. Stop a timer on the device where you started it.

## What's new in 1.29.0

- **A flower when you finish,** in place of the coloured pieces. It opens on the card, and its open petals are the part of your day that's done. Petals drift down from your tick.
- **The day's list done:** the full flower stands on the card and petals fall over the window.
- **A step** gets one small blossom on its tick.
- With *less motion* on, the flower still shows, without movement.

## What's new in 1.28.1

- **A focus on a task no longer touches the Day Log.** The day's total is added up from the Focus Log. The Day Log is written only by *Plan tomorrow*.

## What's new in 1.28.0

- **Stopping the timer is rewarded too.** A routine shows your days in a row; a task shows the minutes you focused and how much of today's time that fills. Ticking a step throws a few pieces. Before, only ticking a task or routine did.
- **An opened routine takes two or three lines, not five:** why, the last 7 days, and the buttons. Totals and the year's numbers show when you point at the squares, and in *Year*. *Edit this routine…* is under "⋯".
- An opened task keeps its buttons beside its name, and asks for its time once, not twice.

## What's new in 1.27.0

- **One note per routine holds everything:** its plan, every time you did it, your words and the summary. The daily note has one line that links to it. Yukti reads every total from these notes, so you can also correct a line there by hand.
- **Moved for you, once:** what the Practice note and the Focus Log knew about routines goes into each routine's own note. The old lines are removed only after every one of them was found in its new place. If something fails, they stay and you're told. (An old `[kind:: …]` label isn't moved; nothing used it.)
- There's no second copy: deleting a routine's note deletes its history. *End this routine* keeps it.
- The plan is one line you can read: `**Plan:** 10m · Sat · 2026-12-26 → 2027-12-25 · goal 42`, with `every day`, `Mon, Thu`, `day 5` or `last day`, and `no end` for a routine without one.
- **Correct anything about a routine.** Open its row on Today: **Times** lists every time you did it. Click one to change its day, start, end, length or words, or to delete it. The summary and the daily note follow.
- **Forgot to log a day?** The days you missed are listed there. Tap one and save. A start time isn't needed.
- **Edit this routine…** (under "⋯"): its name, reason, length, days, first and last day. A new name keeps the whole history and renames its note. New days count from today, or from the start if the old ones were a mistake.
- Unticking a routine that was timed takes its times out everywhere, and Undo brings them back.

## What's new in 1.26.0

- **A routine's name in the daily note is a link to its own note,** so one click opens it, and every day you did it shows under *Backlinks* there.

## What's new in 1.25.1

- Windows are warm honey unless you choose another colour.

## What's new in 1.25.0

- **The running bar is bright** and easy to spot: honey, coral, pink, blue, green, or the same as your theme. Paused is grey.
- **Choose the colours:** Settings → Yukti → *Colours*. Windows can be warm honey, sage green, rose, navy, clay, grey, or the same as your theme. Day Logger's windows follow it. Each one has a light and a dark version.

## What's new in 1.24.3

- **Dark mode:** windows have their own deep green look, buttons included.
- **The page behind a window stays clear,** not darkened or blurred.

## What's new in 1.24.2

- **Adding a routine:** pick how long with one tap (5m, 10m, 15m, 30m, 45m, 1h), or *Other…* for your own.

## What's new in 1.24.1

- **Windows have a sage green frame** in every theme, so they stand apart from the page and the buttons stand out.

## What's new in 1.24.0

- **A routine's note sums itself up** under *Summary*: consistency, days in a row, all days, done, missed, total time, and each month with the dates you missed. It's kept up to date, and what you write yourself stays.
- **Starting a routine asks *What will I do?*, stopping asks *What did you get done?*** Both go on that day's line in its note. Leave them empty if you like: Enter goes on. Longer thoughts have their own box.

## What's new in 1.23.0

- **Every time you do a routine it's added to the routine's own note too,** under *Time log*: start and end when you used the timer, or the time and length when you ticked it. The daily note gets its line as before. Undo takes both out.

## What's new in 1.22.0

- **Rituals are now called routines,** on every screen and in new lines. Lines and notes that still say *ritual* are read as before, and your settings stay.

## What's new in 1.21.1

- **A ritual's note is made when you add the ritual,** not only when you first write in it. Older rituals get theirs the next time you tick or start them.
- **Without a folder of its own it goes beside the Day Log,** because its entries are dated. Setting: *Folder for ritual notes*.

## What's new in 1.21.0

- **Works in a Work OS vault.** On its first start beside Work OS Logger it sets itself up: *todo / doing*, `est_mins`, `actual_mins`, its folders and its Time Log heading. Setting: *Words used in task notes*.
- **Ignore routines:** checkboxes under headings you name (such as *Shutdown*), and kinds of notes you name. Settings → *Which notes are read*.
- **`[mins:: 45]` on finished lines,** if you want other tools to add up your time. Off unless you turn it on.
- **One timer at a time** now includes Work OS Logger's timer.

## What's new in 1.20.2

- **The current task is one slim line now,** in Yukti and in your notes: project › task, the step, why, the clock and small icon buttons. Hover to read long names in full. A phone shows the step, the clock, Pause and Stop. Points and best streak are in the settings only.

## What's new in 1.20.1

- **Shrink the running bar to a small timer.** Press the two arrows at its right end. Drag the small timer anywhere (or use the arrow keys); it stays there, on this device. Click it for the whole bar. This replaces the ✕.
- **Fixed:** the bar stayed at the bottom, or above the tabs, after the last update. It's now at the top of the open note unless you choose another place in the settings.

## What's new in 1.20.0

- **The running bar sits at the top of the note you're in,** below the tabs, in a line of its own, so it covers nothing. It moves with you from note to note. The setting *Running bar on a computer* still has the floating bar at the bottom.

## What's new in 1.19.0

- **Every ritual can have its own note.** Press the pen on its row, or write in the Stop window when its timer ends. Your words go under that day's date, newest day first. The note is made the first time you write.
- **The daily note only gets a link** at the end of the ritual's line, so nothing is written twice.
- **Setting:** *Folder for ritual notes*. Empty = beside the Practice note.

## What's new in 1.18.0

- **The current task is back at the top** of Today and Board: project › task, the step, and why. Start focus, Pause, Step, Stop and Mark done are on it. With nothing in progress it offers *Choose a task*.
- **The running bar shows only while a timer runs,** and hides while that card is on screen.
- **Review shows every old task in one list,** grouped by note. Give one task a verdict from its row, or tick several (or a whole note) and give them one verdict, with one Undo. *One at a time* is still there, and your choice is remembered.

## What's new in 1.17.0

- **The running bar floats** at the bottom centre of the window, small and rounded, so your tabs keep the top. ✕ hides it until the next task. The strips at the top or bottom are still there: setting *Running bar on a computer*.
- **It says project › task, the step, and why.**

## What's new in 1.16.0

- **Windows stand apart from the page:** their own tint, a coloured edge and a darker page behind. Related questions sit together in boxes, and every field and choice has an edge.
- **Fixed: the running bar at the top or bottom.** On a computer its colour stopped after a few centimetres and the name was missing. It now covers the full width, with a coloured line and buttons with an edge.

## What's new in 1.15.0

- **Click a date to change it,** on any row or board card. One window holds both dates, *Do it on* and *Deadline*, with Today, Tomorrow, In a week and none. A task without a date has a small calendar icon. In the "⋯" menu it's *Change dates…* (was *Do on a day…*).
- **Pick the day while you add a task:** the box shows its day ("Today"). Click that to open the calendar. The *Add task* window has *Do it on* too.
- **The add box stands out:** framed, with an Add button, at the top of Today and Tomorrow. A half-typed task stays when the screen is redrawn.
- **Fixed:** a task linked to a project with `[project:: [[Name]]]` showed `]]` after its title.

## What's new in 1.14.0

- **Rituals in a year:** every ritual in one table: due, done, missed, consistency, longest run and time. Click a name to see each day of the year. Open it with **Year** under Rituals, or the command *Rituals this year*.
- **The same table in any note:** a code block named `yukti-year`. Write a year inside it (`2026`) to always show that year.
- **A reward you can't miss:** a card says how far you got ("3 of 5 done", "7 days in a row!") while its ring fills. The coloured pieces used to fade almost at once; now they stay long enough to see. With *less motion* on, the card still shows, without movement.
- **Show me** beside *Celebrate finished tasks* in the settings plays it once.

## What's new in 1.13.0

- **The board's rounded boxes on every screen:** Today, Tomorrow, Rituals, the calendar's day, Review lists and project pages.
- **Today counts:** total, done and left, with a bar that moves when you finish something. *done today* opens the list of finished tasks.
- **A reward when you finish:** pieces fly from the tick, more of them when the day's list is done. Setting: *Celebrate finished tasks*. Off when your device asks for less motion.
- **Calendar:** the day is below the month again and opens and closes. The panel button puts it beside the month on a wide screen (setting: *day beside the month*).
- **Open a task to see and tick its steps,** and add one, on Today, the Calendar, Review and project pages.
- **Board cards in a fixed order:** name, facts, then project and buttons.
- **Projects is a list,** one line each, in columns.
- New rituals no longer write `[kind:: …]`. Old lines are kept as they are.

## What's new in 1.12.0

- **One line per task and ritual,** with icons for the facts: ✓ by 15:30 = it fits, ✕ 45m = it doesn't fit today, a calendar = its day. Hover or open the row for the words.
- **Click a name to open its details** right there: note, purpose, whether it fits, and its time. Click again to close. The page or tick-box icon (or `Ctrl`+click on the name) opens the note. On a phone, a closed row shows only the next step; open it for the rest.
- **The Calendar shows everything on a day:** planned tasks, deadlines, goals, rituals, and what you worked on or finished. Today also lists *Do now*, in progress and overdue tasks. On a wide screen the day sits beside the month.
- **Less empty space** on Today, Plan tomorrow, Board, Projects and Review.
- **Add ritual** no longer asks which part of you it grows.
- **Privacy checks are stricter:** `npm test` also fails if the built files contain a disk path, an e-mail address, a source map, or a way to open pages or other programs.

## What's new in 1.11.0

- **Calendar tab:** a month with your tasks, goals and project ends. Pick a day to see it, and add a task for that day, a task due that day, or a goal (a note with `type: goal` and `deadline:`). Arrow keys move between days.
- **Today takes half the space:** one line of details under each task, no big panel for the first one.
- **Do on a day…** in every task's "⋯" menu: plan it for any day. The deadline isn't changed.
- **Tasks in the [Calendar](https://github.com/liamcain/obsidian-calendar-plugin) plugin:** dots on their days (red = deadline, accent colour = planned), names on hover, and a *Coming up* list under the month. Setting: *Tasks in the Calendar plugin*. Nothing is sent anywhere, and it does nothing without that plugin.

## What's new in 1.10.2

- A task you add for today shows right away. Older *Do now* tasks come after it.

## What's new in 1.10.1

- **5m** is now one of the reminder choices.

## What's new in 1.10.0

- **Today, Tomorrow and Rituals open and close** like a list, and stay how you left them. The heading still shows the count.
- **Tomorrow on the Today screen:** what's planned or due tomorrow, a box to add something, *Do today* to bring a task forward. "⋯" → *Do tomorrow* moves one the other way.
- **Works with Day Logger 2.0:** one timer at a time, with an offer to go back to the paused one. Time you log there on a task counts here, once.

## What's new in 1.9.0

- **Plain lines in your notes.** Every focus is written the moment it starts and completed when it stops: one line in the daily note (`- 11:20-12:05 [[Goals]] › **Step 1** _45 min_`) and one in the task note's *Time log*, with purpose and total under its title. The `yukti-time` block turns into these lines on the next focus. A line you reword is never overwritten.
- **One Start window:** what you'll do (a step or your own words), purpose (required), what can distract you, start, optional end, reminder. An end in the past saves finished work without a timer.
- **Stop asks what you got done.** Pause, resume, and change step while it runs. Time on a step adds up into its task.
- **Can it be done today?** Every task on Today says whether it still fits, from your free time, your real pace and when your day ends.
- **Banner** with the running task on every screen: top, bottom or off, for computer and phone separately.
- **Icons:** a page (task note) or tick box (one line) on every row. Tap it to open the note, at that line. Ctrl+click = new tab. A flag shows and changes the priority.
- **Settings** in eight folding groups. Every place it writes can be changed. Daily notes follow Periodic Notes, or Obsidian's Daily notes.

## What's new in 1.8.0

- **Rituals on any schedule:** every day, chosen days of the week (`[on:: Mon, Thu]`), or a day of the month (`[on:: day 5]`, `[on:: last day]`).

## What's new in 1.7.0

- **Weekly rituals:** once a week on a day you choose. They show from that day until done.
- **Time in the task note:** a `yukti-time` block lists every start, end and time. Added by itself after the first focus (Settings: *Show time in task notes*).
- **Forgot to stop?** Answer a check-in late and it asks when you really stopped.
- **Forgot to start?** Pick how long ago in the Focus dialog, or use "⋯" → *Time spent…* to add, correct or delete a session.

## What's new in 1.6.0

- **Focus Log:** every focus on a task is saved with its start, end and minutes, one line each (Settings: *Focus log note*). Routines keep theirs in their own notes.
- **The day in your daily note:** add a code block named `yukti-day`. It shows that day's focus, finished tasks and rituals. The date comes from the note's name, or write one inside the block.

## What's new in 1.5.3

- **Whole task time:** pick from the list, or **Other time…** to type `0120`, `25` or `4d`. It means the whole task; rows show what's done and left.
- **Phone:** Yukti and Focus icons in the top bar of every note (Settings to turn off).

## What's new in 1.5.2

- **Time field:** type `0130`, `1:30`, `45` (minutes) or `3d`.
- **Time in days:** `[est:: 3d]` or `2w`, typed in the time field. A day means your free time per day; a task in days adds at most one day to today's plan.

## What's new in 1.5.1

- **Calmer look:** no boxes around text; rare actions sit in one “⋯” menu; colour only means status, the next task, or a warning.
- **Rituals:** daily, with no end date. Tick them, or time them with one tap.
- **Focused time:** today and the last 7 days, tasks and rituals together.

## What's new in 1.5.0

- **Today:** at most your Do-now limit, each with a time, against the time you really have.
- **Plan tomorrow:** what slipped and why, one correction, tomorrow's picks. Saves one line per day in the day log and shows the reason that keeps repeating.
- **Real-pace estimates:** focus time is saved as `[spent:: 50m]`. After 3 finished tasks with an estimate, plans use your real pace.
- **Purpose:** Focus and new practices ask why it matters, and save it as `[why:: …]`.
- **Discipline:** promises kept ÷ promises made over 14 days.
- **Planned day and deadline are separate:** `[scheduled:: …]` and `[due:: …]`.
- **Review:** open tasks older than 14 days leave the board and wait here, all in a list or one at a time, with Undo.
- **Move to…:** Someday, your own lists, or ignore one checkbox or a whole note (`tasks: false`).
- **Practice:** skills you repeat daily. One tap logs a session; the row shows days and total time. Each one has its own note, which is its only record.
- **Project deadlines:** `deadline:` in the project note shows the hours a week it needs.
- Empty template checkboxes are ignored.

## Boards and projects

- **Projects tab → New project:** name, finish line, first todo. Creates `<projects folder>/<Name>/<Name>.md` (`type: project`).
- **Click a project** (or *Open todos*): its page lists every todo grouped In progress · Do now · Open · Done. Type in the box and press Enter to add a `- [ ]` line under the note's `## Tasks` heading.
- **Click a task's title** to open it up: it lists its subtasks, with a box to add more. In a task note, new subtasks go under `## Subtasks`. For a checkbox line, they're added as an indented line under it. The page or tick-box icon opens the note.
- **Focus** (crosshair icon) on any open card, *Focus next* on a project card, or the command *Focus on a task…*. The task goes In progress, any other In-progress task steps back to Do now, and the focus dialog opens.
- Task notes in the no-project tasks folder (default `<projects folder>/Tasks`) count as *Not in a project*, not as a project called "Tasks".

## Privacy

Works fully offline. No network calls, no accounts, no analytics, no code loaded from outside; `npm test` checks the built file for all of these. Everything is plain text in your own notes, plus settings in the plugin's `data.json` (don't share that file: it can hold the running task's name). Check-in notifications never show the task's name.

What the plugin can't control: if the vault is synced (Git, Obsidian Sync, OneDrive), your tasks go wherever the vault goes.

## Develop

`../shared/` holds code used by Yukti and Day Logger. `styles.css` is built from `../shared/shared.css` and `src/styles.css`; edit those.

```
npm install
npm run build     # tsc --noEmit + esbuild → main.js
npm test          # planning rules, every line rewrite, and the offline check
```
