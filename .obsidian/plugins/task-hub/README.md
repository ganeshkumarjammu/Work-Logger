# Task Hub (Obsidian plugin)

A kanban board and project view over every checkbox in your vault. Notes stay the source of truth: moving a card rewrites the checkbox in the note.

## Install in any vault

1. Copy `main.js`, `manifest.json`, `styles.css` into `<vault>/.obsidian/plugins/task-hub/` (or unzip `task-hub-<version>.zip` there).
2. Obsidian → Settings → Community plugins → enable **Task Hub**.
3. Settings → Task Hub: set your **Projects folder** and **Ignore these folders** (templates, archive).

## Tasks view (opens first)

- **Projects** down the side (or a picker on narrow panes), with **New project** at the bottom. With Work OS Logger on, a project gets its full folder (home, Info, Learning, Explain, Tasks), the same as Menu → N.
- **Tasks** of the chosen project, grouped Do now · In progress · Open · Done. Add one at the top: a checkbox in the project note's `## Tasks`, or tick **Own task note** for a note from your Task Note template.
- **Click a task** to see its steps (subtasks), nested as deep as they go; task notes show them under their headings. Add a step at the bottom, or **⋯ → Add a step inside** on any step. **⋯** also changes status and priority, opens the note at that line, and deletes (with a confirmation).

## Syntax

| Write | Status |
| --- | --- |
| `- [ ]` | Open |
| `- [!]` | Do now |
| `- [/]` | In progress |
| `- [x]` | Done |
| `- [-]` | Cancelled |

Fields (Dataview or Tasks-emoji style, both read): `[priority:: high|medium|low]` or ⏫🔼🔽, `[due:: YYYY-MM-DD]` or 📅, `[est:: 1h30m]`, `[project:: [[Note]]]`.

- **Subtasks:** indented checkboxes under a task.
- **Task notes:** frontmatter `type: task` or the task tag. Reads `status`, `priority`, `due`, `timeEstimate`/`est`, `project`/`projects`, so it works with TaskNotes files too.
- **Projects:** each sub-folder (or note) of the projects folder, plus any note with `type: project`.

## Develop

```
npm install
npm run build     # tsc --noEmit + esbuild → main.js
```
