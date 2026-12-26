import { TFile, normalizePath, type App } from "obsidian";
import { parseLog, upsertDay, type DayEntry } from "./insight";
import type { TaskHubSettings } from "./settings";

/** The day log is an ordinary note. This only reads it and rewrites single lines. */
export class DayLog {
  entries: DayEntry[] = [];
  private queue: Promise<void> = Promise.resolve();

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  path(): string {
    const p = normalizePath(this.settings().dayLogFile);
    return p.endsWith(".md") ? p : `${p}.md`;
  }

  async reload(): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.path());
    this.entries = file instanceof TFile ? parseLog(await this.app.vault.cachedRead(file)) : [];
  }

  /** Adds focus minutes (or takes them off, after a correction) to that day's line, one write at a time so two can't overwrite each other. */
  addFocus(date: string, minutes: number): Promise<void> {
    this.queue = this.queue.catch(() => undefined).then(() => {
      const e = this.entries.find((x) => x.date === date) ?? { date, done: 0, slipped: [], correction: "", focus: 0 };
      return this.save({ ...e, focus: Math.max(0, e.focus + minutes) });
    });
    return this.queue;
  }

  async save(entry: DayEntry): Promise<void> {
    const path = this.path();
    const file = this.app.vault.getAbstractFileByPath(path);
    if (file instanceof TFile) {
      await this.app.vault.process(file, (data) => upsertDay(data, entry));
    } else {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      await this.app.vault.create(path, upsertDay("# Day Log\n\nOne line per day, written by Task Hub's Plan tomorrow.\n\n", entry));
    }
    this.entries = [...this.entries.filter((e) => e.date !== entry.date), entry].sort((a, b) => a.date.localeCompare(b.date));
  }
}
