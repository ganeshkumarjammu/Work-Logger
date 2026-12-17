import { Notice, TFile, moment, normalizePath, type App } from "obsidian";
import type { WorkOsApi } from "./bridge";
import { NOTE_WORDS, type Priority, type StatusKey, type Task } from "./model";
import { TASK_LINE, applyPriority, applyStatus, insertUnderHeading } from "./parse";
import type { TaskHubSettings } from "./settings";

const today = (): string => moment().format("YYYY-MM-DD");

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

  async addTask(text: string, priority: Priority): Promise<void> {
    const s = this.settings();
    const path = normalizePath(s.inboxFile.endsWith(".md") ? s.inboxFile : `${s.inboxFile}.md`);
    const line = applyPriority(`- [ ] ${text.trim()}`, priority, s.fieldFormat);
    const existing = this.app.vault.getAbstractFileByPath(path);
    if (existing instanceof TFile) {
      await this.app.vault.process(existing, (data) =>
        s.inboxHeading ? insertUnderHeading(data, s.inboxHeading, line) : `${data.replace(/\s*$/, "")}\n${line}\n`,
      );
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, s.inboxHeading ? `${s.inboxHeading}\n${line}\n` : `${line}\n`);
    }
    new Notice(`Task added to ${path}${s.inboxHeading ? ` (${s.inboxHeading.replace(/^#+\s*/, "")})` : ""}`);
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
