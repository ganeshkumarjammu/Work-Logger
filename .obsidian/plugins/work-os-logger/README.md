# Work OS Logger

An Obsidian add-on for this vault: a ⏱ Task Timer, a ✏️ Quick Log, and one menu for interruptions, tasks, the Inbox, meetings and reports. Every number is rebuilt from the notes, so the vault syncs cleanly between laptop and phone.

The guide for using it is in the vault: `00_Home/How_To_Use.md` (with a full example) and `00_Home/Situations.md` (what to press when real life happens). This file is the short reference plus how to rebuild the add-on.

## Shortcuts

| Key | Opens | Left-bar button | Command (Ctrl+P) |
|---|---|---|---|
| **Ctrl+Shift+K** | ⏱ **Task Timer**: start, stop or log time on a task | ⏱ timer (or click the status bar) | `Task Timer (start, stop or log)` |
| **Ctrl+Shift+J** | ✏️ **Quick Log**: log one action with its time and optional tags | ✏️ pencil | `Quick Log (log an action)` |
| **Ctrl+Shift+M** | **Work OS Menu**: everything else, then press one letter | grid | `Work OS Menu (open)` |

On a Mac, Ctrl is Cmd. Inside the Task Timer, **☰ More** also opens the menu. Every menu letter is also a command (Ctrl+P → "Work OS Logger"), so any of them can get its own key in Settings → Hotkeys. A few seconds after start-up the add-on warns if another command uses one of the three keys; Menu → **K** runs that check again. Command ids never change, so keys you set yourself survive updates and renames.

## ⏱ Task Timer (Ctrl+Shift+K)

Task · What (required) · Start (now) · End (optional) · Focus for · Write to (only with a task). No end = ▶ Start; with end = ✔ Save; while timing = ⏹ Stop, then ✅ / 🟡 / 😵.

## ✏️ Quick Log (Ctrl+Shift+J)

For one action that needs no timer.

| Box | |
|---|---|
| **What did you do?** | Required. May start with a time: `3:00 called Sam`, `3pm`, `15:00`, `9.30` |
| **At** (optional) | Time picker. Wins over a typed time. Empty (✕) = the typed time, else now |
| **Tags** (optional) | `call client` or `#call, #client` → `#call #client`. Not remembered |
| **Task** | Any note, type to search. Remembered. Empty = today's note only |
| **Write to** | Both / Task note / Today's note. Only shown with a task. Remembered |

The timer is never touched. When the picked task is the one being timed and no time was given, the line also says how far in you are (`(12m in)`).

## One timeline: everything goes under `## Time Log`

Timed sessions, interruptions and Quick Log lines all go under the time-log heading, so a day reads top to bottom as one timeline:

```
## Time Log
- 14:00-14:25 [mins:: 25] 🔨 [[Report]] — write the first 3 lines ✅
- 14:30-14:40 [mins:: 10] ⚡ Interruption — 📞 A call · Sam
- 14:40 📝 [[Report]] — called Sam back #call #client
```

A 📝 line has no `[mins:: ]`, so it is never counted in totals, the scoreboard or the weekly report. To keep Quick Log lines in a separate section instead: Settings → Work OS Logger → *Quick Log writes under* → the notes heading (`## Notes as I go` by default).

## Work OS Menu (Ctrl+Shift+M)

Everyday letters first; the rest is under "Sometimes".

| Key | Action | Notes |
|---|---|---|
| S | ⏱ Task Timer / ⏹ Stop | Same as Ctrl+Shift+K. Stop asks ✅ / 🟡 / 😵 |
| J | ✏️ Quick Log | Same as Ctrl+Shift+J |
| C | Pause / continue | Pausing logs the time so far |
| I | Something came up | A call, a message, a person, something else (timed now); an urgent task (switch); already over (log N minutes ending now); remember for later (Inbox) |
| T | New task | Name, Add to (any note, remembered), make a task note. Add, or add and start |
| D | Task done | |
| A | See all tasks | Filter: All, Today + late, This week, On a date. Sorted by priority, then date |
| E | Next step | Logs the step that just ended, keeps timing, asks what is next |
| B | Go back to my task | After an interruption or an urgent switch |
| R | Open an old task | Lists open tasks with priority, date and time spent, then starts it |
| Q | Date & priority | For the timed, pinned or open task |
| Z | Undo last log | |
| M | Meeting | |
| V | Save copied text | To the task (under `## 2 Gather`), the project or the Inbox |
| P | Clear the Inbox | |
| U | Copy today's status | |
| W | This week's report | |
| O, H, N, F, K, X | Today's note, Home, new project, file history, check hotkeys, remove samples | |

## Use it in another vault

1. **Copy the plugin.** Close the other vault in Obsidian first. Copy `main.js`, `manifest.json` and `styles.css` from this folder into `<other vault>/.obsidian/plugins/work-os-logger/`. Do not copy `data.json`: it holds this vault's settings and last log. In PowerShell (change `$dst` to your vault):

   ```powershell
   $src = "C:\x05_Projects\06_Programming\WorkOS-Vault\.obsidian\plugins\work-os-logger"
   $dst = "D:\OtherVault\.obsidian\plugins\work-os-logger"
   New-Item -ItemType Directory -Force $dst | Out-Null
   Copy-Item "$src\main.js","$src\manifest.json","$src\styles.css" $dst
   ```

   Or by hand: in File Explorer, make a `work-os-logger` folder inside the other vault's `.obsidian\plugins` folder and copy the three files into it. `.obsidian` is hidden: View → Show → Hidden items.
2. **Turn it on.** Open the vault → Settings → Community plugins → turn community plugins on if they are off → switch on **Work OS Logger**.
3. **Point it at the vault.** Settings → Work OS Logger → **Detect from this vault** (reads Daily notes / Periodic Notes / Templates; check the folders it fills in) → **Set up this vault** (makes the folders, Home, Tasks, All Tasks, Inbox and today's note; nothing existing is changed).
4. **Copy the templates (recommended).** The add-on does not copy templates. Without them, task notes get a bare built-in starter (title, Asked, Time Log). Copy `90_Templates/Task_Note.md` and `90_Templates/Daily.md` into the templates folder set in step 3. Keep the `## 2 Gather` and `## Time Log` headings: the add-on writes under them.
5. **Optional:** copy the guide pages from `00_Home` (How To Use, Situations, Task Procedure) if you want the guide in that vault too.
6. Press **Ctrl+Shift+K** (⏱ Task Timer), **Ctrl+Shift+J** (✏️ Quick Log) or **Ctrl+Shift+M** (menu). A clashing key is reported a few seconds after start-up; Menu → K checks again.

**Updating it later:** after a rebuild here, copy the same three files again (`data.json` in the other vault stays, so its settings are kept), then turn the add-on off and on there. The menu footer shows the loaded version. Settings are per vault, so changing folders in one vault never affects another.

Settings you can change: every folder (daily, weekly, tasks, projects, templates, inbox, meetings, archive, the Work OS notes folder), the daily note name format (any date format, subfolders allowed, e.g. `YYYY/MM/YYYY-MM-DD`), the daily template, the time-log heading (any level, e.g. `### ⏱ Log`), where Quick Log writes (time log or notes heading), the notes heading, newest-at-the-top, Write to, daily goal, the forgotten-timer check, weekends and meeting names. Lines under the old `## Time Log` heading keep counting after the heading is changed. Changing a folder does not move existing notes.

## Folder layout and names

```
00_Home/        Home, Now, File_History, the guides
01_Inbox/       Inbox.md, new notes land here
02_Journal/     Daily/ Weekly/ Monthly/ Quarterly/ Yearly/  (Days.base)
03_Work/        Tasks.md, All_Tasks.md, Task_Board.base
   Tasks/       one-off task notes (no project)
   Projects/    Projects_Index.md, one folder per project:
      Team_Offsite/  Team_Offsite.md, _Info, _Learning, _Explain, Tasks/
04_Knowledge/   How-To/, Issues_Solved/, Tools/
05_Company/     Processes/, Products/
06_People/      people notes, Meetings/
07_Growth/      lessons, skills, Proof_of_Work, Ideas/, Experiments/
90_Templates/   Daily, Task_Note, Project, Project_Info, Weekly_Review …
99_Archive/
```

**Names have no spaces.** Words are joined with `_`; hyphens stay only where they already belong (dates `2026-11-25`, weeks `2026-W02`, words like `How-To`), so every separator has one job: `06_People/Meetings/2026-01-06_Weekly_Meeting.md`. The add-on names new notes this way too: *Call the supplier* becomes `Call_the_supplier.md`, while the heading inside keeps the words as typed. Templates are found as `Task_Note.md` first, then the old spaced name, so older vaults keep working.

**Why tasks and projects share `03_Work`:** a task note is the same thing (`type: task`) whether it belongs to a project or not, and the add-on finds tasks by that property, not by folder. Two top-level folders only made you choose "which folder?" every time and look in two places. Now one-off tasks go in `03_Work/Tasks/`, project tasks in `03_Work/Projects/<Project>/Tasks/`, and the lists sit on top. In Settings the *Tasks folder* is `03_Work` and the *Projects folder* is `03_Work/Projects`.

**Journal subfolders:** the daily notes folder is `02_Journal/Daily`, weekly reports go to `02_Journal/Weekly`, and Periodic Notes is set to `Monthly/`, `Quarterly/` and `Yearly/` under `02_Journal`.

## Where things are written

| What | Task note | Daily note (`02_Journal/Daily/YYYY-MM-DD.md`) |
|---|---|---|
| Timed session | `## Time Log`: `- 2026-11-18 14:00-14:20 [mins:: 20] 🔨 what` | `## Time Log`: `- 14:00-14:20 [mins:: 20] 🔨 [[Task]] · [[Project]] — what` |
| Quick Log | `## Time Log`: `- 2026-11-18 14:12 📝 text (12m in) #tag` | `## Time Log`: `- 14:12 📝 [[Task]] — text #tag` |
| Interruption | | `## Time Log`: `- 14:30-14:40 [mins:: 10] ⚡ Interruption — 📞 A call · who` |
| Copied text (V) | `## 2 Gather` | |

"Write to" (on the Task Timer and Quick Log screens) decides which of the two columns gets the line. Interruptions and work with no task always go to the daily note. The scoreboard, streak and weekly report count only the `[mins:: ]` lines in the daily notes.

The Task_Note template (`90_Templates/Task_Note.md`) starts with an *At a glance* box (next action, blocked by), then the 7 steps, a collapsed keys reminder, and `## Time Log` last. Keep `## 2 Gather` and `## Time Log` named as they are: the add-on writes under them.

Task note properties used: `status` (todo, doing, waiting, done), `project`, `due` (YYYY-MM-DD), `priority` (high, medium, low), `actual_mins`, `last_worked`, `done`.
Checkbox lines anywhere: `- [ ] text ⏫ 📅 2026-12-01` (⏫ high, 🔼 medium, 🔽 low).

`00_Home/Now.md` holds the running timer, the paused task and the pinned task, so they follow you between devices. Do not edit it by hand.

## Files

| File | What |
|---|---|
| `src/core.ts` | Pure logic (parsing, dates, priority, the Now note). No Obsidian imports, so it can be tested in Node |
| `src/ui.ts` | Plain-DOM drawing of the scoreboard, the menu and the task list |
| `.plugin-source/shared/bloom.ts`, `bloom.css` | The flower, shared with Task Hub. After changing `bloom.css`, copy it to the end of `styles.css` |
| `src/main.ts` | The add-on: commands, modals, timer, logging |
| `main.js` | The built file Obsidian loads. Rebuild it after changing `src` |
| `styles.css` | Uses Obsidian theme variables, so it follows light, dark and custom themes |

## Rebuilding

The vault has no `package.json`. The build borrows the tools from `../obsidian-focus-logger/node_modules` (TypeScript 5.6, esbuild 0.24, the `obsidian` types). From the vault folder:

```sh
NM=../obsidian-focus-logger/node_modules
P=.obsidian/plugins/work-os-logger

# strict type check: a tsconfig that maps "obsidian" to $NM/obsidian, with "strict": true and "files": ["$P/src/main.ts"]
node $NM/typescript/bin/tsc -p path/to/that/tsconfig.json

# bundle
$NM/.bin/esbuild $P/src/main.ts --bundle --format=cjs --target=es2020 --platform=browser \
  --external:obsidian --external:electron "--external:@codemirror/*" "--external:@lezer/*" \
  --outfile=$P/main.js
```

Then raise `version` in `manifest.json`, and turn the add-on off and on in Obsidian (Settings → Community plugins). The menu footer shows the loaded version.

## Changes

- **4.15.0**: a flower when you finish. Finishing a task opens a flower on a card: its petals are the project's finished tasks, and petals fall over the window when all of them are done. Stopping the timer or saving time does the same for the daily goal. A ticked checkbox gets one small blossom. No card for an interruption or a session you marked as distracted. Setting: *Celebrate finished work*, with *Show me*. When Task Hub finishes the task, only Task Hub shows its flower.
- **4.11.0**: no spaces in names. New task, project and meeting notes are named with `_` (`Call_the_supplier.md`, `Team_Offsite/Team_Offsite_Info.md`, `2026-11-25_Weekly_Meeting.md`); headings keep the words as typed. New default folders: `00_Home`, `01_Inbox`, `02_Journal/Daily` and `/Weekly`, `03_Work` (tasks) with `03_Work/Projects`, `06_People/Meetings`, `90_Templates`, `99_Archive`. Project parts are `_Info`, `_Learning`, `_Explain` (templates `Project_Info` …); notes made by older versions are still found. This vault was restructured to match (Growth and Insights merged into `07_Growth`).

- **4.10.0**: clear names: ⏱ **Task Timer** (Ctrl+Shift+K), ✏️ **Quick Log** (Ctrl+Shift+J, was "Note the time"), **Work OS Menu** (new default key Ctrl+Shift+M; the hotkey check covers all three). Quick Log has an optional **At** time picker and optional **Tags**, and writes under `## Time Log` by default as a `📝` line (never counted as time), so the day is one timeline; a setting puts it back under the notes heading. Practical Task Note template.
- **4.9.0**: the Ctrl+Shift+J box has Task (any note, type to search) and Write to (Both / Task note / Today's note), both remembered until changed. No task = today's note only. Before a note was ever picked, the note being timed is suggested.
- **4.8.0**: New task is one screen: name, **Add to** (any note in any folder, type to search; remembered until changed; ✕ = the Tasks list), *Make a task note* (remembered). The checkbox goes under Next (this week) or Tasks in that note, else a new ## Tasks at its end. Task notes are made next to the chosen note (Tasks list → Task Notes, project home → its Tasks folder). Enter = add and keep working; Add and start opens the Start screen (and offers to come back to a running timer). Finishing a task ticks its box in any note.
- **4.7.0**: the Task box on the Start screen is a type-to-search box over every note in the vault (no folder or task type needed). Empty box suggests the remembered task, open task notes and recently opened notes; ✕ clears it (no task = today's note only). Time is logged under the time-log heading of whatever note you pick.
- **4.6.0**: Note the time has its own key, Ctrl+Shift+J, and a ✏️ ribbon button. Type 3:00 ate lunch (also 3pm, 15:00, 9.30; no time = now). It writes a diary line to today's note; it goes to a task note too only while that task is being timed. The hotkey check covers both keys.
- **4.5.0**: works in any vault. All folders, the daily note name format and template, the time-log and notes headings, and newest-at-the-top are settings; Detect from this vault and Set up this vault buttons; folder and note type-ahead in the settings. Home, Tasks and All Tasks are created when missing. Daily template: Notes as I go and a short shutdown reflection. Needs Obsidian 1.4.10 or newer.
- **4.4.0**: one Session screen for start, log and stop (Ctrl+Shift+M, the ⏱ ribbon button, or the status bar). Ctrl+Shift+M now opens it instead of the menu; the menu is behind ☰ More or the grid button. Removed: the Day box (always today), the Pick-task (G), Write-to (Y) and Log (L) menu items (all on the screen now), five of the seven ribbon buttons, and the 'ask what kind of work' setting. Choosing 'No task' clears the remembered task. Phone layout: 44px targets, 16px inputs, full-width buttons.
- **4.3.0**: every start goes through the Start screen: task, 'What will you do now?' (required), focus length (15/25/45/60/no limit), and Write to (shown only when a task is picked; no task = today's note only). Choices are remembered and the picked task becomes the pinned one. Status bar and Home show the promise and progress (12/25 min); a 🎯 notice when the focus time is reached. At Stop, one tap: ✅ did it / 🟡 partly / 😵 got distracted, written at the end of the log line, with today's count. The design follows Munger's psychology of misjudgment (commitment, quick reward, loss aversion, inversion, contrast); see How To Use.
- **4.2.0**: Log panel (L, the status-bar clock, or the clock button): task, where to write, day, start, optional end and what on one screen; both choices stay. No end = start the clock from that time; with an end = save the entry. While timing it edits the start and stops. Start (S) no longer asks what kind of work (Settings → Ask what kind of work turns it back on). Hand-edited Time Log lines update the task's actual_mins and the day's totals after 2 seconds. 'Log time I forgot' is replaced by the panel.
- **4.1.0**: simpler menu. The 8 everyday buttons (S, J, C, I, T, G, D, A) come first in plain words; everything else is under "Sometimes", drawn smaller. Shorter choices in "Something came up" and "New task". Letters and command ids are unchanged, so hotkeys keep working.
- **4.0.0**: pin a task (G); where to log (Y, also in Settings); date & priority (Q); All Tasks date filter and priority sorting; New task can add with a date & priority.
- **3.9.0**: jot a time-stamped note while the timer runs (J).
- **3.8.0**: pause / continue (C); interruptions by type (call, message, met someone), urgent-task switch, log an interruption after the fact; New task no longer stops the running timer unless you choose to.
