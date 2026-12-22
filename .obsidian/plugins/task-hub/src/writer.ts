import { Notice, TFile, moment, normalizePath, type App } from "obsidian";
import type { WorkOsApi } from "./bridge";
import { NOTE_WORDS, type Priority, type Project, type StatusKey, type Task } from "./model";
import { TASK_LINE, applyDue, applyPriority, applyStatus, insertUnderHeading, withChild, withStep, withoutBlock } from "./parse";
import type { TaskHubSettings } from "./settings";

const today = (): string => moment().format("YYYY-MM-DD");

/** "Call the supplier" → "Call_the_supplier", the way Work OS names its files and folders. */
export function fileSlug(s: string): string {
  return s
    .replace(/[\\/:*?"<>|#^[\]]/g, " ")
    .trim()
    .replace(/\s+-\s+/g, "_")
    .replace(/\s*&\s*/g, "_and_")
    .replace(/\s+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const parentFolder = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");
const inFolder = (folder: string, name: string): string => normalizePath(folder ? `${folder}/${name}` : name);

export interface NewTask {
  text: string;
  priority: Priority;
  /** YYYY-MM-DD or null. */
  due: string | null;
  /** null = no project (the inbox). */
  project: Project | null;
  /** A task note of its own (steps, time log) instead of one checkbox line. */
  asNote: boolean;
}

/** What a status change did, so the board can celebrate only real changes and offer the right undo. */
export type WriteResult = "applied" | "handed-off" | "skipped";

/** Every change goes back into the note. The board never stores task state of its own. */
export class TaskWriter {
  constructor(
    private readonly app: App,
    private readonly settings: () => TaskHubSettings,
    private readonly workOs: () => WorkOsApi | null,
  ) {}

  async setStatus(task: Task, status: StatusKey): Promise<WriteResult> {
    if (task.kind === "note") {
      // Work OS finishes a task note its own way (stops its timer, ticks its boxes, counts the week)
      const wos = this.workOs();
      if (status === "done" && wos && this.settings().noteVocab === "workos" && (await wos.finish(task.path))) return "handed-off";
      const words = NOTE_WORDS[this.settings().noteVocab];
      const ok = await this.editFrontmatter(task.path, (fm) => {
        fm["status"] = words.status[status];
        if (status === "done") fm[words.doneKey] = today();
        else delete fm[words.doneKey];
      });
      return ok ? "applied" : "skipped";
    }
    const ok = await this.editLine(task.path, task.line, task.raw, (l) => applyStatus(l, status, today(), this.settings().fieldFormat));
    return ok ? "applied" : "skipped";
  }

  async setSubtaskStatus(path: string, line: number, raw: string, status: StatusKey): Promise<void> {
    await this.editLine(path, line, raw, (l) => applyStatus(l, status, today(), this.settings().fieldFormat));
  }

  async setPriority(task: Task, priority: Priority): Promise<void> {
    if (task.kind === "note") {
      await this.editFrontmatter(task.path, (fm) => {
        if (priority === "none") delete fm["priority"];
        else fm["priority"] = priority;
      });
      return;
    }
    await this.editLine(task.path, task.line, task.raw, (l) => applyPriority(l, priority, this.settings().fieldFormat));
  }

  /** A task in a project (its home note's Tasks list, or a task note in its Tasks folder) or in the inbox. */
  async createTask(t: NewTask): Promise<void> {
    const text = t.text.trim();
    if (!text) return;
    if (t.asNote) {
      await this.createTaskNote(text, t);
      return;
    }
    const s = this.settings();
    const home = t.project?.notePath ? this.app.vault.getAbstractFileByPath(t.project.notePath) : null;
    if (!(home instanceof TFile)) {
      // no home note to hold it: the inbox, tagged with the project so it still lands in the right place
      const tag = t.project ? ` [project:: ${t.project.name}]` : "";
      await this.addTask(`${text}${tag}`, t.priority, t.due);
      return;
    }
    const line = applyDue(applyPriority(`- [ ] ${text}`, t.priority, s.fieldFormat), t.due, s.fieldFormat);
    await this.app.vault.process(home, (data) => insertUnderHeading(data, "## Tasks", line));
    new Notice(`Task added to ${home.basename}`);
  }

  private async createTaskNote(text: string, t: NewTask): Promise<void> {
    const wos = this.workOs();
    let path: string | null = null;
    if (wos?.createTask) {
      path = await wos.createTask(text, t.project?.name ?? null);
    } else {
      // Work OS is off: a plain task note next to the project (or the inbox), linked from the same list
      const s = this.settings();
      const name = fileSlug(text) || "Task";
      const folder = t.project?.notePath ? inFolder(parentFolder(t.project.notePath), "Tasks") : parentFolder(normalizePath(s.inboxFile));
      path = inFolder(folder, `${name}.md`);
      if (!this.app.vault.getAbstractFileByPath(path)) {
        await this.ensureFolder(folder);
        const words = NOTE_WORDS[s.noteVocab];
        const project = t.project ? `"[[${t.project.name}]]"` : "";
        await this.app.vault.create(path, `---\ntype: task\nstatus: ${words.status.open}\nproject: ${project}\ncreated: ${today()}\n---\n# ${text}\n\n## Steps\n- [ ] \n`);
        const home = t.project?.notePath ? this.app.vault.getAbstractFileByPath(t.project.notePath) : null;
        if (home instanceof TFile) await this.app.vault.process(home, (data) => insertUnderHeading(data, "## Tasks", `- [ ] [[${name}]]`));
        else await this.addTask(`[[${name}]]`, "none", null, false);
      }
      new Notice(`Task note added: ${name}`);
    }
    if (!path || (t.priority === "none" && !t.due)) return;
    await this.editFrontmatter(path, (fm) => {
      if (t.priority !== "none") fm["priority"] = t.priority;
      if (t.due) fm["due"] = t.due;
    });
  }

  /** A step (subtask) under a task: nested under its line, or in a task note's Plan steps. */
  async addSubtask(task: Task, text: string): Promise<boolean> {
    const clean = text.trim();
    if (!clean) return false;
    if (task.kind === "note") return this.processFile(task.path, (data) => withStep(data, clean));
    return this.addChild(task.path, task.line, task.raw, clean);
  }

  /** A step nested under any checkbox line (a task or one of its steps). */
  async addChild(path: string, line: number, raw: string, text: string): Promise<boolean> {
    const clean = text.trim();
    if (!clean) return false;
    return this.processFile(path, (data) => withChild(data, line, raw, clean), true);
  }

  /** Removes a checkbox line and every step nested under it. */
  async removeLine(path: string, line: number, raw: string): Promise<boolean> {
    return this.processFile(path, (data) => withoutBlock(data, line, raw), true);
  }

  /** A project: Work OS makes the full folder (home, Info, Learning, Explain, Tasks); without it, a folder and home note. */
  async createProject(raw: string): Promise<string | null> {
    const name = fileSlug(raw);
    if (!name) return null;
    const wos = this.workOs();
    if (wos?.createProject) return wos.createProject(raw);
    const s = this.settings();
    const folder = inFolder(s.projectsFolder, name);
    const path = inFolder(folder, `${name}.md`);
    if (!this.app.vault.getAbstractFileByPath(path)) {
      await this.ensureFolder(inFolder(folder, "Tasks"));
      await this.app.vault.create(path, `---\ntype: project\nstatus: active\nstart: ${today()}\n---\n# ${raw.trim()}\n\n## Why this exists\n- \n\n## Tasks\n`);
    }
    new Notice(`Project "${name}" created`);
    return name;
  }

  private async ensureFolder(folder: string): Promise<void> {
    if (!folder || this.app.vault.getAbstractFileByPath(folder)) return;
    const parent = parentFolder(folder);
    if (parent) await this.ensureFolder(parent);
    await this.app.vault.createFolder(folder);
  }

  /** Edits a whole file; `fn` returns null when the line it needed has changed, and nothing is written. */
  private async processFile(path: string, fn: (data: string) => string | null, lineCheck = false): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("Task Hub: that note no longer exists.");
      return false;
    }
    let applied = false;
    await this.app.vault.process(file, (data) => {
      const next = fn(data);
      if (next === null) return data;
      applied = true;
      return next;
    });
    if (!applied && lineCheck) new Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return applied;
  }

  async addTask(text: string, priority: Priority, due: string | null = null, notify = true): Promise<void> {
    const s = this.settings();
    const path = normalizePath(s.inboxFile.endsWith(".md") ? s.inboxFile : `${s.inboxFile}.md`);
    const line = applyDue(applyPriority(`- [ ] ${text.trim()}`, priority, s.fieldFormat), due, s.fieldFormat);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      await this.app.vault.process(existing, (data) =>
        s.inboxHeading ? insertUnderHeading(data, s.inboxHeading, line) : `${data.replace(/\s*$/, "")}\n${line}\n`,
      );
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      await this.ensureFolder(folder);
      await this.app.vault.create(path, s.inboxHeading ? `${s.inboxHeading}\n${line}\n` : `${line}\n`);
    }
    if (notify) new Notice(`Task added to ${path}${s.inboxHeading ? ` (${s.inboxHeading.replace(/^#+\s*/, "")})` : ""}`);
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

  /** Rewrites one line, but only if it still matches what the board saw. Stops silent edits to the wrong line. */
  private async editLine(path: string, line: number, expected: string, fn: (line: string) => string): Promise<boolean> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("Task Hub: that note no longer exists.");
      return false;
    }
    let applied = false;
    await this.app.vault.process(file, (data) => {
      const lines = data.split("\n");
      const current = lines[line];
      if (current === undefined) return data;
      const cr = current.endsWith("\r");
      const body = cr ? current.slice(0, -1) : current;
      if (body !== expected || !TASK_LINE.test(body)) return data;
      lines[line] = `${fn(body)}${cr ? "\r" : ""}`;
      applied = true;
      return lines.join("\n");
    });
    if (!applied) new Notice("Task Hub: that line changed since the board loaded. The board has refreshed. Try again.");
    return applied;
  }
}
