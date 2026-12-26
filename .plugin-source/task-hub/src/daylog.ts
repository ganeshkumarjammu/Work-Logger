import { TFile, normalizePath, type App } from "obsidian";
import { parseLog, upsertDay, type DayEntry } from "./insight";
import type { TaskHubSettings } from "./settings";

/** The day log is an ordinary note. This only reads it and rewrites single lines. */
export class DayLog {
  entries: DayEntry[] = [];

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  path(): string {
    const p = normalizePath(this.settings().dayLogFile);
    return p.endsWith(".md") ? p : `${p}.md`;
  }

  async reload(): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.path());
    this.entries = file instanceof TFile ? parseLog(await this.app.vault.cachedRead(file)) : [];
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
