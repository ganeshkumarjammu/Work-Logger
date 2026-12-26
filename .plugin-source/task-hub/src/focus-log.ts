import { TFile, normalizePath, type App } from "obsidian";
import { appendFocus, parseFocusLog, replaceFocus, withoutRoutines, type FocusSession } from "./diary";
import type { TaskHubSettings } from "./settings";

const HEADER = "# Focus Log\n\nOne line per focus: start → end · minutes · what. Written by Task Hub.\n";

/** Every focus on a task with its start and end, in an ordinary note. Routines keep theirs in their own notes. Each change touches one line. */
export class FocusLog {
  sessions: FocusSession[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  path(): string {
    const p = normalizePath(this.settings().focusLogFile);
    return p.endsWith(".md") ? p : `${p}.md`;
  }

  async reload(): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.path());
    this.sessions = file instanceof TFile ? parseFocusLog(await this.app.vault.cachedRead(file)) : [];
  }

  /** One write at a time, so two can't both try to create the note. */
  add(s: FocusSession): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(() => this.write(s));
    return this.queue;
  }

  /** Corrects one session, or deletes it when `to` is null. */
  replace(from: FocusSession, to: FocusSession | null): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(async () => {
      const file = this.app.vault.getAbstractFileByPath(this.path());
      if (!(file instanceof TFile)) throw new Error("The Focus Log note is missing.");
      this.sessions = parseFocusLog(await this.app.vault.process(file, (data) => replaceFocus(data, from, to)));
    });
    return this.queue;
  }

  /** After they have moved to the routines' own notes. */
  dropRoutines(): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(async () => {
      const file = this.app.vault.getAbstractFileByPath(this.path());
      if (file instanceof TFile) this.sessions = parseFocusLog(await this.app.vault.process(file, (data) => withoutRoutines(data)));
    });
    return this.queue;
  }

  private async write(s: FocusSession): Promise<void> {
    const path = this.path();
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) {
      this.sessions = parseFocusLog(await this.app.vault.process(file, (data) => appendFocus(data, s)));
      return;
    }
    const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
    if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
    const text = appendFocus(HEADER, s);
    await this.app.vault.create(path, text);
    this.sessions = parseFocusLog(text);
  }
}
