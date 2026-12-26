import { Notice, TFile, type App } from "obsidian";
import { cleanName, type FocusSession } from "./diary";
import type TaskHubPlugin from "./main";
import { oldRecords, withoutOldRecords, type PracticeBook } from "./practice-log";
import { bookOf, holdsOldRecords, parseRoutine, timedOf, withOldRecords, type RoutineFile } from "./routine-file";
import type { TaskHubSettings } from "./settings";

/** Where routine notes live when no folder is chosen: beside the Day Log, because their entries are dated. */
export const routineFolder = (s: Pick<TaskHubSettings, "ritualFolder" | "dayLogFile">): string =>
  s.ritualFolder || (s.dayLogFile.includes("/") ? s.dayLogFile.slice(0, s.dayLogFile.lastIndexOf("/")) : "");

const folderOf = (path: string): string => (path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "");

/** Reads every routine's own note. They are the only record: nothing is kept anywhere else. */
export class PracticeStore {
  book: PracticeBook = { practices: [], sessions: [] };
  timed: FocusSession[] = [];
  private readonly notes = new Map<string, RoutineFile>();

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  /** In the routines' folder, or anywhere else when its properties say so. */
  owns(file: TFile): boolean {
    return file.extension === "md" && (this.notes.has(file.path) || folderOf(file.path) === routineFolder(this.settings()) || ["routine", "ritual"].includes(String(this.app.metadataCache.getFileCache(file)?.frontmatter?.["type"])));
  }

  async reload(): Promise<void> {
    const files = this.app.vault.getMarkdownFiles().filter((f) => this.owns(f));
    const texts = await Promise.all(files.map(async (f) => ({ f, text: await this.app.vault.cachedRead(f) })));
    this.notes.clear();
    for (const { f, text } of texts) this.keep(f, text);
    this.count();
  }

  async update(file: TFile): Promise<void> {
    this.put(file, await this.app.vault.cachedRead(file));
  }

  /** The note as it was just written, so what you see never waits for a second reading. */
  put(file: TFile, text: string): void {
    if (!this.owns(file)) return;
    this.keep(file, text);
    this.count();
  }

  drop(path: string): boolean {
    const had = this.notes.delete(path);
    if (had) this.count();
    return had;
  }

  async write(file: TFile, fn: (text: string) => string): Promise<void> {
    this.put(file, await this.app.vault.process(file, fn));
  }

  private keep(file: TFile, text: string): void {
    const note = parseRoutine(text, file.basename);
    if (note) this.notes.set(file.path, note);
    else this.notes.delete(file.path);
  }

  /** Two notes with one name: the one in the routines' folder counts, never both. */
  private own(): [string, RoutineFile][] {
    const home = routineFolder(this.settings());
    const seen = new Set<string>();
    return [...this.notes].sort(([a], [z]) => Number(folderOf(z) === home) - Number(folderOf(a) === home) || a.localeCompare(z)).filter(([, n]) => !seen.has(n.name) && seen.add(n.name));
  }

  private count(): void {
    const files = this.own().map(([, n]) => n);
    this.book = bookOf(files);
    this.timed = files.flatMap(timedOf);
  }

  all(): { file: TFile; note: RoutineFile }[] {
    return this.own().flatMap(([path, note]) => {
      const file = this.app.vault.getAbstractFileByPath(path);
      return file instanceof TFile ? [{ file, note }] : [];
    });
  }

  find(name: string): { file: TFile; note: RoutineFile } | null {
    return this.all().find((x) => x.note.name === name) ?? null;
  }
}

/**
 * Once: what the Practice note and the Focus Log knew about routines moves into each routine's own note.
 * The old lines go only when every one of them was found in its new place.
 */
export async function moveOldRecords(plugin: TaskHubPlugin): Promise<void> {
  const { app, settings, focusLog, ritualNotes, practice } = plugin;
  const path = settings.practiceFile.endsWith(".md") ? settings.practiceFile : `${settings.practiceFile}.md`;
  const found = app.vault.getAbstractFileByPath(path);
  const old = found instanceof TFile ? found : null;
  const records = oldRecords(old ? await app.vault.read(old) : "", focusLog.sessions, cleanName);
  if (records.size === 0) return;
  try {
    for (const [name, r] of records) {
      const file = await ritualNotes.make({ name, why: r.practices[r.practices.length - 1]?.why ?? "" });
      await practice.write(file, (t) => withOldRecords(t, file.basename, r, settings.taskLogHeading));
      if (practice.find(name)?.file !== file || !holdsOldRecords(await app.vault.read(file), file.basename, name, r)) throw new Error(`“${file.path}” doesn't hold everything about “${name}”`);
    }
    if (old) await app.vault.process(old, withoutOldRecords);
    await focusLog.dropRoutines();
    new Notice(`Each routine now keeps everything in its own note: ${[...records.keys()].join(", ")}.`, 10000);
  } catch (e: unknown) {
    new Notice(`Your routines could not be moved into their own notes, so the old records are kept: ${e instanceof Error ? e.message : String(e)}`, 0);
  }
}
