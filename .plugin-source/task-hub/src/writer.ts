import { Notice, TFile, TFolder, moment, normalizePath, type App } from "obsidian";
import { PRIORITIES, STATUSES, noteStatus, cleanFieldText, type NewProject, type NewTask, type Priority, type Project, type StatusKey, type Subtask, type Task, type TaskPatch, type Undo } from "./model";
import { TASK_LINE, applyPatch, applyPriority, applyStatus, formatEst, parseEst, spentAfter } from "./parse";
import type { TaskHubSettings } from "./settings";
import { workOsFiles } from "../../shared/work-os";

const today = (): string => moment().format("YYYY-MM-DD");

/** Every change goes back into the note. The board never stores task state of its own. */
export class TaskWriter {
  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  /** Applies a patch in one edit. Returns how to undo it, or null if nothing was written. */
  async apply(task: Task, asked: TaskPatch): Promise<Undo | null> {
    const { writeSpent, writeWhy } = this.settings();
    const { addSpent, why, ...rest } = asked;
    const patch: TaskPatch = { ...rest, ...(addSpent !== undefined && writeSpent ? { addSpent } : {}), ...(why !== undefined && writeWhy ? { why } : {}) };
    if (Object.keys(patch).length === 0) return null;
    if (task.kind === "note") return this.applyToNote(task.path, patch);
    const { path, line, raw } = task;
    const after = await this.editLine(path, line, raw, (l) => applyPatch(l, patch, today(), this.settings().fieldFormat));
    if (after === null) return null;
    return async () => {
      await this.editLine(path, line, after, () => raw);
    };
  }

  private async applyToNote(path: string, patch: TaskPatch): Promise<Undo | null> {
    const before = new Map<string, unknown>();
    const { noteVocab, dailyMinutes } = this.settings();
    const wos = noteVocab === "workos";
    const ok = await this.editFrontmatter(path, (fm) => {
      const put = (key: string, value: unknown): void => {
        before.set(key, fm[key]);
        if (value === undefined) delete fm[key];
        else fm[key] = value;
      };
      // Write to the property the note already uses, so template fields stay the single source.
      if (patch.scheduled !== undefined) put("scheduled", patch.scheduled ?? undefined);
      if (patch.due !== undefined) put(["due", "deadline"].find((k) => k in fm) ?? "due", patch.due ?? undefined);
      const est = ["timeEstimate", "estimate", "est", "est_mins"].find((k) => k in fm) ?? (wos ? "est_mins" : "estimate");
      if (est === "est_mins") {
        // Its name says minutes, so it holds a plain number.
        if (patch.estDays) put(est, Math.round(patch.estDays * dailyMinutes));
        else if (patch.estMinutes !== undefined) put(est, patch.estMinutes);
      } else if (patch.estDays !== undefined) put(est, `${patch.estDays}d`);
      else if (patch.estMinutes !== undefined) put(est, patch.estMinutes === null ? null : formatEst(patch.estMinutes).replace(" ", ""));
      if (patch.addSpent) {
        const spent = spentAfter(parseEst(fm["spent"] ?? (wos ? fm["actual_mins"] : null)), patch.addSpent);
        if (wos && !("spent" in fm)) put("actual_mins", spent ?? 0);
        else put("spent", spent === null ? undefined : formatEst(spent).replace(" ", ""));
      }
      if (patch.why !== undefined) put("why", cleanFieldText(patch.why));
      if (patch.list !== undefined) put("list", patch.list ?? undefined);
      else if (patch.status !== undefined && patch.status !== "someday" && "list" in fm) put("list", undefined);
      if (patch.status !== undefined) {
        put("status", noteStatus(noteVocab, patch.status));
        put(wos ? "done" : "completedDate", patch.status === "done" ? today() : undefined);
      }
    });
    if (!ok) return null;
    return async () => {
      await this.editFrontmatter(path, (fm) => {
        for (const [key, value] of before) {
          if (value === undefined) delete fm[key];
          else fm[key] = value;
        }
      });
    };
  }

  /** `tasks: false` hides a note's checkboxes from Task Hub; removing it brings them back. */
  async setNoteIgnored(path: string, ignored: boolean): Promise<Undo | null> {
    const ok = await this.editFrontmatter(path, (fm) => {
      if (ignored) fm["tasks"] = false;
      else delete fm["tasks"];
    });
    if (!ok) return null;
    return async () => {
      await this.setNoteIgnored(path, !ignored);
    };
  }

  async setSubtaskStatus(path: string, line: number, raw: string, status: StatusKey, quiet = false): Promise<void> {
    await this.editLine(path, line, raw, (l) => applyStatus(l, status, today(), this.settings().fieldFormat), quiet);
  }

  async setPriority(task: Task, priority: Priority): Promise<Undo | null> {
    if (task.kind === "note") {
      let before: unknown;
      const put = (value: unknown): Promise<boolean> => this.editFrontmatter(task.path, (fm) => {
        before = fm["priority"];
        if (value === undefined) delete fm["priority"];
        else fm["priority"] = value;
      });
      if (!(await put(priority === "none" ? undefined : priority))) return null;
      const old = before;
      return async () => {
        await put(old);
      };
    }
    const { path, line, raw } = task;
    const after = await this.editLine(path, line, raw, (l) => applyPriority(l, priority, this.settings().fieldFormat));
    if (after === null) return null;
    return async () => {
      await this.editLine(path, line, after, () => raw);
    };
  }

  /** Creates a task note from the template, every value filled with a default, then opens it. */
  async addTaskNote(t: NewTask, projectFolder: string | null): Promise<TFile> {
    const s = this.settings();
    if (s.noteVocab === "workos") return this.addWorkOsTask(t, projectFolder);
    const folder = normalizePath(projectFolder ?? (s.tasksFolder || `${s.projectsFolder ? `${s.projectsFolder}/` : ""}Tasks`));
    const safe = t.text.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100) || "Untitled task";
    let path = normalizePath(`${folder}/${safe}.md`);
    for (let n = 2; this.app.vault.getAbstractFileByPath(path); n++) path = normalizePath(`${folder}/${safe} ${n}.md`);

    const now = moment();
    const values: Record<string, string> = {
      title: t.text.replace(/"/g, "\u201d"),
      date: now.format("YYYY-MM-DD"),
      datetime: now.format("YYYY-MM-DD HH:mm"),
      priority: ABCD[t.priority],
      eisenhower: EISENHOWER[t.priority],
      deadline: t.deadline ?? "",
      project: t.project ? `[[${t.project}]]` : "",
      next_action: "Decide the first 2-minute step",
      done_when: "",
    };
    const tpl = s.taskTemplate ? this.app.vault.getAbstractFileByPath(s.taskTemplate.endsWith(".md") ? s.taskTemplate : `${s.taskTemplate}.md`) : null;
    const raw = tpl instanceof TFile ? await this.app.vault.read(tpl) : BUILT_IN_TEMPLATE;
    const body = raw.replace(/{{\s*(\w+)\s*}}/g, (whole, key: string) => values[key] ?? whole);

    if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    const file = await this.app.vault.create(path, body);
    if (t.scheduled) await this.editFrontmatter(path, (fm) => (fm["scheduled"] = t.scheduled));
    new Notice(`Task note created: ${path}`);
    return file;
  }

  /** A task note the way Work OS makes them: its template and names, in the project's Tasks folder, linked from the project or the list. */
  private async addWorkOsTask(t: NewTask, projectFolder: string | null): Promise<TFile> {
    const s = this.settings();
    const make = workOsFiles(this.app, s.projectsFolder, s.tasksFolder)?.createTask;
    let path = make ? await make(t.text, t.project) : null;
    if (path === null) {
      const folder = normalizePath(projectFolder ? `${projectFolder}/Tasks` : s.tasksFolder || "Tasks");
      const slug = underscored(t.text) || "Task";
      let name = slug;
      for (let n = 2; this.app.vault.getMarkdownFiles().some((f) => f.basename === name); n++) name = `${slug}_${n}`;
      const values: Record<string, string> = { title: t.text, asked: t.text, date: today(), project: t.project ?? "No project" };
      const tpl = s.taskTemplate ? this.app.vault.getAbstractFileByPath(s.taskTemplate.endsWith(".md") ? s.taskTemplate : `${s.taskTemplate}.md`) : null;
      const raw = tpl instanceof TFile ? await this.app.vault.read(tpl) : WORKOS_TEMPLATE;
      path = normalizePath(`${folder}/${name}.md`);
      if (!this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, raw.replace(/{{\s*(\w+)\s*}}/g, (whole, key: string) => values[key] ?? whole));
      const home = projectFolder ? this.app.vault.getAbstractFileByPath(normalizePath(`${projectFolder}/${projectFolder.split("/").pop() ?? ""}.md`)) : null;
      if (home instanceof TFile) await this.app.vault.process(home, (data) => insertUnderTasks(data, `- [ ] [[${name}]]`));
      else await this.addTask(`[[${name}]]`, "none");
    }
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error("The task note could not be made.");
    if (t.priority !== "none" || t.deadline || t.scheduled) {
      await this.editFrontmatter(path, (fm) => {
        if (t.priority !== "none") fm["priority"] = PRIORITIES[t.priority].label.toLowerCase();
        if (t.deadline) fm["due"] = t.deadline;
        if (t.scheduled) fm["scheduled"] = t.scheduled;
      });
    }
    return file;
  }

  async addTask(text: string, priority: Priority): Promise<void> {
    const path = normalizePath(this.settings().inboxFile.endsWith(".md") ? this.settings().inboxFile : `${this.settings().inboxFile}.md`);
    const line = applyPriority(`- [ ] ${text.trim()}`, priority, this.settings().fieldFormat);
    const heading = this.settings().inboxHeading.replace(/^#+\s*/, "").trim();
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      await this.app.vault.process(existing, (data) => (heading ? insertUnderHeading(data, line, [heading.toLowerCase()], heading) : `${data.replace(/\s*$/, "")}\n${line}\n`));
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, `${heading ? `## ${heading}\n` : ""}${line}\n`);
    }
    new Notice(`Task added to ${path}`);
  }

  /** A goal note with its day filled in. The rest is asked inside the note. */
  async addGoal(text: string, deadline: string): Promise<TFile> {
    const s = this.settings();
    const inbox = s.inboxFile.includes("/") ? s.inboxFile.slice(0, s.inboxFile.lastIndexOf("/")) : "";
    const folder = normalizePath(s.goalsFolder || inbox || "/");
    const name = safeName(text);
    if (!name) throw new Error("Write the goal first.");
    const base = `${folder === "/" ? "" : `${folder}/`}G - ${name} (by ${moment(deadline).format("D MMM YYYY")})`;
    if (this.app.vault.getAbstractFileByPath(`${base}.md`)) throw new Error("That goal already exists.");
    const days = moment(deadline).diff(moment(today()), "days");
    const body = [
      "---",
      "type: goal",
      "status: active",
      `created: ${today()}`,
      `horizon: ${days <= 45 ? "month" : days <= 120 ? "quarter" : "year"}`,
      `deadline: ${deadline}`,
      "area: ",
      "measure: ",
      "confidence: 50",
      "tags: [type/goal]",
      "---",
      "",
      `# ${text.trim()}`,
      "",
      "**How will someone else see that it's done?** ",
      "",
      "**Why does it matter to me?** ",
      "",
      "**Hours a week it needs, and what I give up for them:** ",
      "",
      "## Milestones",
      "- [ ] ",
      "",
      "## Projects for this goal",
      "- ",
      "",
    ].join("\n");
    if (folder !== "/" && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    const file = await this.app.vault.create(`${base}.md`, body);
    new Notice(`Goal added: ${file.path}`);
    return file;
  }

  /** Creates `<projects folder>/<Name>/<Name>.md`. Refuses a name that already exists. */
  async createProject(p: NewProject): Promise<TFile> {
    const { projectsFolder: root, tasksFolder, noteVocab } = this.settings();
    const wos = noteVocab === "workos";
    const name = wos ? underscored(p.name) : safeName(p.name);
    if (!name) throw new Error("Give the project a name.");
    const folder = normalizePath(root ? `${root}/${name}` : name);
    if (this.app.vault.getAbstractFileByPath(folder)) throw new Error(`“${name}” already exists. Pick another name.`);
    const first = p.firstTodo.trim();
    const make = wos ? workOsFiles(this.app, root, tasksFolder)?.createProject : undefined;
    if (make && (await make(p.name))) {
      const home = this.app.vault.getAbstractFileByPath(normalizePath(`${folder}/${name}.md`));
      if (!(home instanceof TFile)) throw new Error("Work OS Logger did not make the project where Task Hub looks for it.");
      const done = p.doneWhen.trim();
      await this.app.vault.process(home, (data) => {
        const text = done ? data.replace(/^(## Done means[ \t]*\r?\n- \[ \]) ?$/m, (_all, head: string) => `${head} ${done}`) : data;
        return first ? insertUnderTasks(text, `- [ ] ${first}`) : text;
      });
      return home;
    }
    const body = [
      "---",
      "type: project",
      "status: active",
      `created: ${today()}`,
      "area: ",
      "tags: [type/project]",
      "---",
      "",
      `# ${p.name.trim()}`,
      "",
      `**Done when:** ${p.doneWhen.trim()}`,
      "",
      "## Tasks",
      first ? `- [ ] ${first}` : "- [ ] Decide the first 2-minute step",
      "",
      "## Notes",
      "",
    ].join("\n");
    await this.app.vault.createFolder(folder);
    const file = await this.app.vault.create(normalizePath(`${folder}/${name}.md`), body);
    new Notice(`Project created: ${name}`);
    return file;
  }

  /**
   * Adds `- [ ] text` under the project note's `## Tasks` heading (made if missing).
   * A folder project with no note of its own gets one, named after the folder.
   */
  async addTodoToProject(project: Project, text: string): Promise<void> {
    const clean = text.trim();
    if (!clean) return;
    const line = `- [ ] ${clean}`;
    let path = project.notePath;
    if (!path) {
      const root = this.settings().projectsFolder;
      const folder = normalizePath(root ? `${root}/${project.name}` : project.name);
      if (!(this.app.vault.getAbstractFileByPath(folder) instanceof TFolder)) throw new Error(`No note or folder found for “${project.name}”.`);
      path = normalizePath(`${folder}/${project.name}.md`);
      if (!this.app.vault.getAbstractFileByPath(path)) {
        await this.app.vault.create(path, `---\ntype: project\nstatus: active\ncreated: ${today()}\narea: \ntags: [type/project]\n---\n\n# ${project.name}\n\n## Tasks\n${line}\n`);
        new Notice(`Added to ${project.name}`);
        return;
      }
    }
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error("That project note no longer exists.");
    await this.app.vault.process(file, (data) => insertUnderTasks(data, line));
    new Notice(`Added to ${project.name}`);
  }

  /**
   * Adds a subtask. Task note: under its `## Subtasks` heading (else `## Tasks`, else a new `## Subtasks`).
   * Checkbox line: an indented line right after the task's last existing subtask, if the task line hasn't moved.
   */
  async addSubtask(task: Task, text: string, status: StatusKey = "open"): Promise<void> {
    const clean = text.trim();
    const box = `- [${STATUSES[status].symbol}]`;
    if (!clean) return;
    const file = this.app.vault.getAbstractFileByPath(task.path);
    if (!(file instanceof TFile)) throw new Error("That note no longer exists.");
    if (task.kind === "note") {
      await this.app.vault.process(file, (data) => insertUnderHeading(data, `${box} ${clean}`, ["subtasks", "tasks"], "Subtasks"));
      return;
    }
    let applied = false;
    await this.app.vault.process(file, (data) => {
      const eol = data.includes("\r\n") ? "\r\n" : "\n";
      const lines = data.split(/\r?\n/);
      const at = whereIs(lines, task.line, task.raw);
      if (at === null) return data;
      const last = lastLine(task.subtasks, task.line) + at - task.line;
      const firstChild = task.subtasks[0];
      const indent = firstChild ? (firstChild.raw.match(/^\s*/)?.[0] ?? "") : `${task.raw.match(/^\s*/)?.[0] ?? ""}\t`;
      lines.splice(last + 1, 0, `${indent}${box} ${clean}`);
      applied = true;
      return lines.join(eol);
    });
    if (!applied) throw new Error("That task moved since the board loaded. Try again.");
  }

  private async editFrontmatter(path: string, fn: (fm: Record<string, unknown>) => void): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("Task Hub: that note no longer exists.");
      return false;
    }
    await this.app.fileManager.processFrontMatter(file, (fm: Record<string, unknown>) => fn(fm));
    return true;
  }

  /**
   * Rewrites one line, but only if it still matches what the board saw. Stops silent edits to the wrong line.
   * Returns the new line, or null if nothing was written.
   */
  private async editLine(path: string, line: number, expected: string, fn: (line: string) => string, quiet = false): Promise<string | null> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("Task Hub: that note no longer exists.");
      return null;
    }
    let written: string | null = null;
    await this.app.vault.process(file, (data) => {
      const lines = data.split("\n");
      const at = whereIs(lines, line, expected);
      if (at === null || !TASK_LINE.test(expected)) return data;
      const cr = lines[at]?.endsWith("\r") === true;
      written = fn(expected);
      lines[at] = `${written}${cr ? "\r" : ""}`;
      return lines.join("\n");
    });
    if (written === null && !quiet) new Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return written;
  }
}

/** The line's place now. A log line written above it moves it down, so if it's not where it was, the only exact copy counts. */
function whereIs(lines: readonly string[], line: number, expected: string): number | null {
  const same = (i: number): boolean => lines[i]?.replace(/\r$/, "") === expected;
  if (same(line)) return line;
  const found = lines.map((_, i) => i).filter(same);
  return found.length === 1 ? (found[0] ?? null) : null;
}

const safeName = (s: string): string => s.replace(/[\\/:*?"<>|#^[\]]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);

/** The deepest line used by a task and its subtasks, so a new subtask goes after all of them. */
function lastLine(nodes: readonly Subtask[], fallback: number): number {
  let max = fallback;
  for (const n of nodes) max = Math.max(max, n.line, lastLine(n.children, n.line));
  return max;
}

export function insertUnderTasks(data: string, line: string): string {
  return insertUnderHeading(data, line, ["tasks"], "Tasks");
}

/**
 * Puts the line after the last non-blank line of the first section whose heading matches one of `names`
 * (tried in order), or appends a new `## <fallback>` section at the end.
 */
export function insertUnderHeading(data: string, line: string, names: readonly string[], fallback: string): string {
  const eol = data.includes("\r\n") ? "\r\n" : "\n";
  const lines = data.split(/\r?\n/);
  const headingIs = (l: string, name: string): boolean => {
    const m = l.trim().match(/^#{1,6}\s+(.*?)\s*$/);
    return m?.[1]?.toLowerCase() === name;
  };
  let start = -1;
  for (const name of names) {
    start = lines.findIndex((l) => headingIs(l, name));
    if (start >= 0) break;
  }
  if (start < 0) return `${data.replace(/\s*$/, "")}${eol}${eol}## ${fallback}${eol}${line}${eol}`;
  const level = (lines[start]?.match(/^#+/)?.[0].length ?? 2);
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const h = lines[i]?.match(/^(#{1,6})\s/);
    if (h && (h[1]?.length ?? 7) <= level) {
      end = i;
      break;
    }
  }
  let at = start;
  for (let i = start + 1; i < end; i++) if ((lines[i] ?? "").trim() !== "") at = i;
  lines.splice(at + 1, 0, line);
  return lines.join(eol);
}

/** Task Hub priority → your ABCD scale and Eisenhower quadrant, so new notes start with sensible defaults. */
const ABCD: Record<Priority, string> = { high: "A", medium: "B", low: "C", none: "B" };
const EISENHOWER: Record<Priority, string> = { high: "do-now", medium: "schedule", low: "eliminate", none: "schedule" };

/** "Call the supplier" → "Call_the_supplier", the way Work OS names files and folders. */
export const underscored = (s: string): string =>
  s.replace(/[\\/:*?"<>|#^[\]]/g, " ").trim().replace(/\s+-\s+/g, "_").replace(/\s*&\s*/g, "_and_").replace(/\s+/g, "_").replace(/_+/g, "_").replace(/^_+|_+$/g, "").slice(0, 100);

const WORKOS_TEMPLATE = `---
type: task
status: todo
project: "{{project}}"
created: {{date}}
due:
priority:
est_mins:
actual_mins: 0
---
# {{title}}

## Steps
- [ ] 

## Time Log
`;

const BUILT_IN_TEMPLATE = `---
title: "{{title}}"
type: task
status: open
created: {{datetime}}
modified: {{datetime}}
priority: {{priority}}
eisenhower: {{eisenhower}}
score: 
deadline: {{deadline}}
estimate: 
area: 
project: "{{project}}"
tags: [type/task]
related: []
---

# {{title}}

**Done when:** {{done_when}}

## Why it matters


## Next action
- [ ] {{next_action}}

## Subtasks


## Notes


## Time log

---
Created from [[{{date}}]]
`;
