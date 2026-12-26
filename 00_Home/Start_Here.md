# Start Here

## 1. Turn on the add-on (one time)
The vault contains a small add-on called **Work OS Logger**. It is already inside this folder; nothing is downloaded.

1. Open this folder in Obsidian ("Open folder as vault"). Use a current version of Obsidian: the table views need 1.9 or newer (Settings → General shows the version).
2. If Obsidian asks whether you trust the author of this vault, choose **Trust author and enable plugins**.
3. If it did not ask: Settings (gear icon) → **Community plugins** → **Turn on community plugins** → switch on **Work OS Logger**. Switch on **Task Hub** and **Day Logger** too if you want them: [[Task_Hub_and_Day_Logger]].
4. You should now see a ⏱ button and a grid button in the left bar and "⏱ Today 0m" at the bottom right, and [[Home]] shows the scoreboard.

To use it on your phone as well, follow [[Sync_Setup]].

## 2. Learn it
Read [[How_To_Use]]: 2 minutes. Then press Ctrl+Shift+K, type one line, Enter.

The add-on sets three hotkeys: **Ctrl+Shift+K** ⏱ Task Timer (type what you will do, Enter), **Ctrl+Shift+J** ✏️ Quick Log (log an action with its time), and **Ctrl+Shift+M** the Work OS Menu. A few seconds after Obsidian starts, the add-on checks whether any other command uses the same keys and warns you if one does (Menu → K runs the check again). To change a key: Settings → Hotkeys → search "Work OS".

## 3. What a project contains
**Menu → N** creates a folder with:

| Part | What goes in it |
|---|---|
| Home note | Why, done means, milestones, task list, decisions |
| Info & Messages | What other people told or sent you (Menu → V) |
| Learning Notes | What you worked out yourself |
| Explain It | How you will explain the project at the end |
| Tasks folder | One note per task, with the 7-step procedure and its time log |

See [[Situations]] for what to press in any real situation, [[Task_Procedure]] for the 7 steps, and [[Habit_Engine]] for why the system is built this way.

## 4. Good to know
- **Views:** the Task Board, Projects, Days, Meetings, People and Knowledge tables are Obsidian's built-in "Bases". They read the properties at the top of each note and update by themselves. Click a column header to sort.
- **Forgot to stop the timer?** If a session runs past 3 hours, you are asked how much to log.
- **Logged by mistake?** Menu → Z.
- **Settings** → Work OS Logger: daily goal (default 4 hours of logged work), where time is written (both notes, task only, daily only), meeting names, weekend rule.
- **Editing a Time Log line by hand is fine.** The numbers are always recalculated from the lines in your daily notes.
- Make tasks, meetings and projects from the menu. The plain "Insert template" command does not fill in project names.
- This vault holds company information. See the caution in [[Sync_Setup]].

## 5. Folder map
No spaces in any folder or file name: words are joined with `_`, hyphens stay only in dates (`2026-11-25`) and words like `How-To`.

| Folder | Question it answers |
|---|---|
| 00_Home | Where do I start? How am I doing? |
| 01_Inbox | What landed on me that I have not decided about yet? |
| 02_Journal | What did I do, and how is it going? `Daily/`, `Weekly/`, `Monthly/`, `Quarterly/`, `Yearly/` |
| 03_Work | What do I owe? `Tasks.md` (the list), `All_Tasks.md` (every open task), `Tasks/` (one-off task notes), `Projects/` (one folder per project, each with its own `Tasks/`) |
| 04_Knowledge | How do I do this faster next time? `How-To/`, `Issues_Solved/`, `Tools/` |
| 05_Company | How does this company work? |
| 06_People | Who does what? What did we agree? `Meetings/` |
| 07_Growth | Am I getting better? Proof of Work, skills, lessons, `Ideas/`, `Experiments/` |
| 90_Templates | The starting point for every new note |
| 99_Archive | Finished or no longer needed |
