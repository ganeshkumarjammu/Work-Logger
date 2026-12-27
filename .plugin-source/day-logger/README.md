# Day Logger (Obsidian plugin)

Write down what your day was made of: what you did, and what you want to remember. Plain lines in your daily note, with a timer you can pause.

*It was called Focus Logger until 1.4.1. Since 2.8 the folder and id are `day-logger` too (before: `focus-logger`). Settings and a running timer are taken over at the first start; switch it on once in Settings → Community plugins, and choose any hotkeys of your own again.*

## Install in any vault

1. Unzip `day-logger-<version>.zip` into `<vault>/.obsidian/plugins/day-logger/`. The folder must have exactly this name.
2. Obsidian → Settings → Community plugins → turn on **Day Logger**.
3. Settings → Day Logger: choose the daily note's heading. The folder and name follow Periodic Notes or Daily notes by themselves.

It works alone, and together with Yukti if you have it.

## Privacy

Works fully offline. No network calls, no accounts, no analytics, no code loaded from outside; `npm test` checks the built file for all of these. Everything is plain text in your own notes, plus settings in the plugin's `data.json`. Reminders never show what you're working on. **Don't share `data.json`:** it holds your settings and the running timer's name.

What the plugin can't control: if the vault is synced (Git, Obsidian Sync, OneDrive), your notes go wherever the vault goes.

## What's new in 2.9.2

- **Start the timer says where it saves,** before you press Start: *daily note*, or the task you chose and its note.

## What's new in 2.9.1

- **A much smaller Log window.** The title row is gone and one slim box is left to type in. The three choices sit beside the ✕, and *Save* sits beside the time.
- **Tighter Start and Stop windows on a phone,** with nothing under the ✕. *No reminder* is now *Off*, so the reminder choices fit on one row.

## What's new in 2.9.0

- **One look for every line, on every device:** the time first, then how long, then what. What you wrote about it goes below, and only when you wrote something:
  ```
  - 04:30-04:36 · 6m · **Prayer**
  	- Why: Gratitude
  	- Result: Peace
  - 06:12-06:17 · 5m · **Brushing**
  - 06:50 · **Came home**
  ```
  Older lines stay as they are. The settings for bold, italic and code boxes, and *Your own format*, are gone: they made the same log look different on each device.
- **Three choices in the Log window, not five:** *Activity* (what you did), *Note* (📝 anything to remember) and *Task* (still to do). An idea or a lesson is a note; add `#idea` if you want to find it again.

## What's new in 2.8.2

- **Phone: windows stay above the keyboard,** are smaller, and keep their button in sight while you type.
- **A shorter Log window:** what it is, your words, Save. The time and the place are one closed line (*10:23-10:33 · 10 min · daily note*); open it only to change them.

## What's new in 2.8.1

- **The timer asks *Still doing this?* after 10 minutes,** not 45, unless you chose another time. *Off* is in the same Start window; Settings → *Timer* changes the usual choice (0 = none).

## What's new in 2.8.0

- **The folder and id are now `day-logger`,** the same as the name.
- Task Hub is now called **Yukti**.

## What's new in 2.7.0

- **Phone: one button at the top of a note, not two.** Its menu has *Log what I did* and the timer. With Yukti 1.30 or later there's one button for both plugins, and Yukti's settings can hide it.

## What's new in 2.5.0

- **Works in a Work OS vault.** On its first start beside Work OS Logger it uses that vault's Time Log heading and writes the minutes so its totals count them.
- **`[mins:: 45]` on finished lines,** if you want other tools to add up your time. Settings → *How a line looks*. Off unless you turn it on.
- **One timer at a time** now includes Work OS Logger's timer.

## What's new in 2.4.0

- **"Task to do" is its own choice in the Log window.** Pick it and the time, the project and the rest close; only the words are asked, and it goes to Yukti's inbox. The tick box at the bottom is gone.
- **Where the line is written is one closed line now:** *Written in: Worklogger, both notes*. Open it only to change that.

## What's new in 2.3.2

- **The running bar is one slim line now,** with small icon buttons. Hover to read long names in full.

## What's new in 2.3.1

- **Shrink the running bar to a small timer.** Press the two arrows at its right end. Drag the small timer anywhere (or use the arrow keys); it stays there, on this device. Click it for the whole bar. This replaces the ✕.
- **Fixed:** the bar stayed at the bottom, or above the tabs, after the last update. It's now at the top of the open note unless you choose another place in the settings.

## What's new in 2.3.0

- **The running bar sits at the top of the note you're in,** below the tabs, in a line of its own, so it covers nothing. It moves with you from note to note. The floating bar at the bottom is still in the setting *Running bar on a computer*.
- **"What are you doing?" always starts empty.** The task you're on is still chosen under *More*.
- **"What's the purpose?"** is a new, optional question. The answer shows on the bar and is written on the line as *Why: …*.

## What's new in 2.2.1

- Small clean-up in the code it shares with Yukti. Nothing changes in how it works.

## What's new in 2.2.0

- **The running bar floats** at the bottom centre of the window, small and rounded, so your tabs keep the top. ✕ hides it until the next task. The strips at the top or bottom are still there: setting *Running bar on a computer*.

## What's new in 2.1.0

- **Windows stand apart from the page:** their own tint, a coloured edge and a darker page behind. Related questions sit together in boxes, and every field and choice has an edge.
- **Fixed: the running bar at the top or bottom.** On a computer its colour stopped after a few centimetres and the name was missing. It now covers the full width, with a coloured line and buttons with an edge.

## What's new in 2.0.2

- **End (optional) in the Start window,** beside Start. An end that's past saves the time without a timer; one still to come sets the reminder.
- The Log window says where *add it to my tasks* puts the task: a new, unticked line in Yukti's inbox note.
- Rounder windows.

## Use it

| I want to… | Computer | Phone |
| --- | --- | --- |
| Write down something I did | `Ctrl+Alt+L`, type, `Ctrl+Enter` | notebook icon |
| Write down a note, an idea or a lesson | notebook icon, pick *Note* | notebook icon |
| Time something as I do it | `Ctrl+Alt+F`, then `Enter` | play icon |
| Time the last task, no window | `Ctrl+Alt+Shift+F` | command *Start the timer on the last task* |
| Pause, resume, stop | the banner, or the status bar | the banner |
| Correct the start or the name | click the time in the banner | command palette, or correct it when you stop |

On a Mac, `Ctrl` is `Cmd` and `Alt` is `Option`. Change keys in Settings → Hotkeys.

- **Forgot to start?** Set the start back in the Start window, or log it afterwards with a length.
- **Forgot to stop?** Answer a reminder late and the Stop window opens with the end set to the reminder's time.
- **Pause** saves the time so far as one line. Resume starts a new line.

## What it writes

In the daily note, in time order:

```
- 11:10-11:20 · 10m · **Call from bank**
- 12:10 · 📝 **Note:** weekly summary by script #idea
- 14:00 · ▶ running · **Team meeting**
```

The line is there from the moment you start, so nothing is lost if Obsidian closes. If you attach a task that has its own note, that note gets a line under *Time log* too. A line you change by hand is never overwritten.

Every place, heading and tag is a setting. The daily note follows Periodic Notes, or Obsidian's Daily notes, unless you say otherwise.

## Together with Yukti

Each works alone. With both on:

- **One timer at a time.** Starting one asks to pause the other, and offers to go back to it afterwards.
- Yukti's open tasks come first when you choose a task.
- Time logged on a task is added to its total in Yukti, once.
- Choose *Task* for something you still have to do: it goes to Yukti's inbox, not into the log.

## Private

It works offline and makes no network calls. `npm test` checks the built files for that, and for disk paths, e-mail addresses and source maps. Notifications never show what you're working on.

## Build

Edit `src/` and `../shared/`, not `main.js` or `styles.css`. Then `npm run build` and `npm test`. The last build before the rewrite is kept in `backup-1.4.1/`.
