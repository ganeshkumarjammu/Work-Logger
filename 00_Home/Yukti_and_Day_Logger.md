# Yukti and Day Logger

Two add-ons that work beside Work OS Logger. They need no internet and no account, and send nothing anywhere.

| I want to… | Use |
|---|---|
| See what fits today, move tasks on a board, plan tomorrow, review old tasks | **Yukti**: the board icon |
| Work on a task with a timer and a purpose | **Yukti** → the crosshair icon |
| Log something that isn't a task: a call, a break, an idea, a lesson | **Day Logger**: the notebook icon, or **Ctrl+Alt+L** |
| Time something that isn't a task | **Day Logger**: the play icon, or **Ctrl+Alt+F** |
| Use the Work OS menu, Quick Log, the scoreboard, status updates | **Work OS Logger**, as before ([[How_To_Use]]) |

## How they fit this vault

- Every timer writes under **Time Log** in today's note, with `[mins:: 45]`, so the Work OS daily total counts all three. Time on a task note is also written in that note and counts in its `actual_mins`.
- **Only one timer runs at a time.** Start a second one and you're asked to pause the first. Start the Work OS timer and the other one pauses by itself.
- Task notes keep the Work OS words: `todo`, `doing`, `done`, `est_mins`, `actual_mins`.
- Quick tasks go to [[Tasks]] under *Next (this week)*.
- The *Shutdown* list and learning notes are routine, so they aren't shown as tasks.
- Their own records are made the first time they're needed: `Focus_Log` (tasks) and `Day_Log` in `02_Journal`. Each routine gets its own note in `08_Growth/Routines`, which holds everything about it: the plan, a line every time you do it, and a summary on top: days done and missed, consistency, total time. When you stop a routine, Yukti asks what will help next time and keeps it under *Try next*. The time after, *Did it help?* moves it to *What works* or *What doesn't work*.

## Install them in another vault

**One at a time, by hand** (computer or phone):
1. Get the zip from `.workos-update/plugins/`: `yukti-2.5.0.zip` or `day-logger-2.9.2.zip`. On a computer you may have to show hidden folders; on GitHub it's just a folder.
2. In your vault, open `.obsidian/plugins/` (make `plugins` if it isn't there). Make a folder named exactly `yukti` or `day-logger`, and unzip into it. `main.js` must be directly inside.
3. Restart Obsidian. Settings → **Community plugins** → turn them on → switch on **Yukti** or **Day Logger**.

Each works without the other, and without Work OS.

**All the Work OS add-ons together** (computer): double-click `.workos-update/Update-Plugins.cmd` and pick your vault. It keeps a copy of every file it replaces.

In a vault with Work OS Logger they set themselves up at the first start. In any other vault, open Settings → Yukti and set your projects folder and the folders to ignore.

## Keep it private

- Share the zips, never the plugin folder: `data.json` in there can hold the name of what you're working on.
- The add-ons send nothing, but the vault goes wherever you sync it (Git, Obsidian Sync, OneDrive). On a company laptop, check that first.
- To check for yourself: the source is in `.plugin-source/`, and `npm test` there fails if the built file contains any way to reach the network.

Related: [[Start_Here]] · [[Sync_Setup]] · [[Home]]

**Had them before 2026-12-26?** Yukti was called *Task Hub* (folder `task-hub`), and Day Logger's folder was `focus-logger`. Switch the old ones off before you switch the new ones on, or your time is written twice. Your settings are taken over at the first start. After that you can delete the old folders.
