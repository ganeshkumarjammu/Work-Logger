import { Notice, TFile, type App } from "obsidian";
import { dailyPath, getDailyNote } from "../../shared/daily";
import { insertUnderHeading } from "../../shared/sections";
import { bare, nameOf, stamp, stampMs, whatOf, type FocusSession } from "./diary";
import { runLabel, type FocusRun } from "./focus";
import type TaskHubPlugin from "./main";
import { cleanFieldText, type Task, type Undo } from "./model";
import { changeDaily, changeTask, dailyLine, dropTimed, finishedLine, joinSaid, linkRitualLine, removeFinished, sortTimes, taskLine, tickInNote, tickRitual, withHeadingOnTop, withRoutineSummary, withSummary, withoutTimeBlock, type Entry, type LineResult } from "./note-log";
import { formatEst } from "./parse";
import { routineSummary, type RoutineEntry } from "./practice-log";

/**
 * Writes what you did into your notes as plain lines: the day into the daily note, the task's story into the task note.
 * The Focus Log stays the record the totals come from; these are its readable copies, always changed together with it.
 */
export class Recorder {
  private queue: Promise<void> = Promise.resolve();
  private readonly app: App;

  constructor(private readonly plugin: TaskHubPlugin) {
    this.app = plugin.app;
  }

  /** One write at a time, so a stop can never overtake its own start. */
  private run(what: string, fn: () => Promise<void>): Promise<void> {
    this.queue = this.queue.then(fn).catch((e: unknown) => {
      new Notice(`Could not write ${what}: ${e instanceof Error ? e.message : String(e)}`, 0);
    });
    return this.queue;
  }

  /** The same, but the caller is told when it fails: for a routine's note, which is the only record. */
  private must(fn: () => Promise<void>): Promise<void> {
    const done = this.queue.then(fn);
    this.queue = done.catch(() => undefined);
    return done;
  }

  /** For tests, and before anything that reads the notes back. */
  settled(): Promise<void> {
    return this.queue;
  }

  // ---------- describing ----------

  private file(path: string | null): TFile | null {
    const f = path === null ? null : this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? f : null;
  }

  private entryOf(o: { start: string; end: string | null; minutes: number; what: string; title: string; path: string | null; ritual: boolean }): Entry {
    const file = this.file(o.path);
    const day = dailyPath(this.app, this.plugin.settings, stampMs(o.start));
    const own = file !== null && this.plugin.index.tasks().some((t) => t.kind === "note" && t.path === file.path);
    return {
      start: o.start, end: o.end, minutes: o.minutes, what: o.what, title: cleanFieldText(o.title),
      mins: this.plugin.settings.minsField,
      kind: o.ritual ? "ritual" : own ? "note" : "inline",
      // A checkbox in the daily note itself doesn't need a link to where you already are.
      link: o.ritual ? this.routineLink(o.title, day) : file && file.path !== day ? this.app.fileManager.generateMarkdownLink(file, day) : "",
    };
  }

  /** A routine's name as a link to its own note, or just its name when it has none. */
  private routineLink(name: string, day: string): string {
    const file = this.plugin.ritualNotes.find(name);
    const plain = cleanFieldText(name);
    return file ? this.app.fileManager.generateMarkdownLink(file, day, "", file.basename === plain ? undefined : plain) : "";
  }

  private running(r: FocusRun): Entry {
    return this.entryOf({ start: stamp(r.startedAt), end: null, minutes: 0, what: r.what, title: r.title, path: r.path, ritual: r.practice !== null });
  }

  private saved(s: FocusSession, title: string): Entry {
    return this.entryOf({ start: s.start, end: s.end, minutes: s.minutes, what: s.ritual ? "" : whatOf(s.name, title), title: s.ritual ? s.name : title, path: s.note === null ? null : `${s.note}.md`, ritual: s.ritual });
  }

  // ---------- writing ----------

  private async inDaily(at: string, make: boolean, fn: (text: string) => string): Promise<void> {
    const s = this.plugin.settings;
    if (!s.writeDaily) return;
    const file = make ? await getDailyNote(this.app, s, stampMs(at)) : this.file(dailyPath(this.app, s, stampMs(at)));
    if (file) await this.app.vault.process(file, fn);
  }

  /** Only a task with its own note keeps a log inside it, and a routine always does. */
  private taskFile(e: Entry, path: string | null): TFile | null {
    if (e.kind === "ritual") return this.plugin.ritualNotes.find(e.title);
    if (!this.plugin.settings.timeInTaskNotes) return null;
    return e.kind === "note" ? this.file(path) : null;
  }

  private async inTask(file: TFile, fn: (text: string) => string): Promise<void> {
    const s = this.plugin.settings;
    const past = this.plugin.focusLog.sessions.filter((x) => !x.ritual && x.note === bare(file.path));
    const title = this.plugin.index.tasks().find((t) => t.kind === "note" && t.path === file.path)?.title ?? file.basename;
    const written = await this.app.vault.process(file, (text) => {
      const plain = withoutTimeBlock(text, past.map((x) => this.saved(x, title)));
      return fn(s.taskLogPlace === "top" ? withHeadingOnTop(plain, s.taskLogHeading) : plain);
    });
    this.plugin.practice.put(file, written);
  }

  /** Time from before starts and ends were kept: it's only in the task's own total. Read before anything is written. */
  private legacy(path: string | null): number {
    const task = this.plugin.index.tasks().find((t) => t.kind === "note" && t.path === path);
    return Math.max(0, (task?.spentMinutes ?? 0) - this.logged(path));
  }

  private mine(path: string | null): FocusSession[] {
    return path === null ? [] : this.plugin.focusLog.sessions.filter((x) => !x.ritual && x.note === bare(path));
  }

  private logged(path: string | null): number {
    return this.mine(path).reduce((n, x) => n + x.minutes, 0);
  }

  private summary(text: string, file: TFile, why: string | null, legacy: number): string {
    const s = this.plugin.settings;
    // A routine's note has a summary of its own: routineSummaries.
    if (!this.plugin.index.tasks().some((t) => t.kind === "note" && t.path === file.path)) return text;
    const n = this.mine(file.path).length;
    const now = this.plugin.focus.run;
    const live = now !== null && now.path === file.path && now.pausedAt === null ? now : null;
    const total = this.logged(file.path) + legacy;
    const bits = [...(total > 0 || !live ? [formatEst(total)] : []), live ? `now: ${live.what || "working on it"}, since ${stamp(live.startedAt).slice(11)}` : `${n} ${n === 1 ? "session" : "sessions"}`];
    return withSummary(text, cleanFieldText(why ?? ""), bits.join(" · "), s.summaryPlace, s.taskLogHeading);
  }

  /** The moment it starts, so the start is on paper even if Obsidian closes. */
  begin(r: FocusRun): void {
    const legacy = this.legacy(r.path);
    void this.run("the start time", async () => {
      const e = this.running(r);
      await this.inDaily(e.start, true, (t) => insertUnderHeading(t, this.plugin.settings.dailyHeading, dailyLine(e)));
      const file = this.taskFile(e, r.path);
      if (file) await this.inTask(file, (t) => this.summary(insertUnderHeading(t, this.plugin.settings.taskLogHeading, taskLine(e), "auto-newest"), file, r.why, legacy));
    });
  }

  /** The start time or the words of the running stretch were corrected. */
  amend(from: FocusRun, to: FocusRun): void {
    const legacy = this.legacy(to.path);
    void this.run("the correction", () => this.move(this.running(from), this.running(to), to.path, (t, file) => this.summary(t, file, to.why, legacy)));
  }

  /** Completes the running lines, once `saved` has put the session in the logs. `session` null = under a minute, so the lines go. */
  finish(r: FocusRun, session: FocusSession | null, got: string, saved: () => Promise<void>): Promise<void> {
    const legacy = this.legacy(r.path);
    return this.run("the end time", async () => {
      await saved();
      // Its note is the only record, so if it was deleted meanwhile it's made again.
      if (r.practice !== null && session) await this.plugin.ritualNotes.make({ name: r.practice, why: r.why });
      const from = this.running(r);
      const to = session ? { ...from, end: session.end, minutes: session.minutes } : null;
      await this.move(from, to, r.path, (t, file) => this.summary(t, file, r.why, legacy), got);
    });
  }

  /** One session was added, corrected or deleted by hand. */
  change(task: Task, from: FocusSession | null, to: FocusSession | null, saved: () => Promise<void>): Promise<void> {
    const legacy = this.legacy(task.path);
    return this.run("the change", async () => {
      await saved();
      const after = (t: string, file: TFile): string => this.summary(t, file, task.why, legacy);
      const now = to ? this.saved(to, task.title) : null;
      if (from) await this.move(this.saved(from, task.title), now, task.path, after);
      else if (now) await this.add(now, task.path, after);
    });
  }

  /** A session from Day Logger, which writes its own lines: only the logs and the total under the title change. */
  counted(task: Task, s: FocusSession): Promise<void> {
    const legacy = this.legacy(task.path);
    return this.run("the time", async () => {
      const file = this.taskFile(this.saved(s, task.title), task.path);
      // An old time block becomes lines before this session is known, or it would be listed twice.
      if (file) await this.inTask(file, (t) => t);
      await this.plugin.focusLog.add(s);
      await this.plugin.dayLog.addFocus(s.start.slice(0, 10), s.minutes);
      if (file) await this.inTask(file, (t) => this.summary(t, file, task.why, legacy));
    });
  }

  private async add(e: Entry, path: string | null, after: (text: string, file: TFile) => string): Promise<void> {
    const s = this.plugin.settings;
    await this.inDaily(e.start, true, (t) => insertUnderHeading(t, s.dailyHeading, dailyLine(e)));
    const file = this.taskFile(e, path);
    if (file) await this.inTask(file, (t) => after(insertUnderHeading(t, s.taskLogHeading, taskLine(e), "auto-newest"), file));
  }

  /** Your own words win: an edited line is left as it is, and you're told. A deleted one is written again. */
  private settle(r: LineResult, to: Entry | null, put: (text: string) => string, where: string, kept: string[]): string {
    if (r.result === "edited") kept.push(where);
    return r.result === "missing" && to !== null ? put(r.text) : r.text;
  }

  private tellKept(kept: readonly string[]): void {
    if (kept.length > 0) new Notice(`You changed that line yourself in ${kept.join(" and ")}, so it's left as you wrote it. The totals are right.`, 10000);
  }

  private async moveDaily(from: Entry, to: Entry | null, kept: string[]): Promise<void> {
    const sameDay = to === null || to.start.slice(0, 10) === from.start.slice(0, 10);
    const putDaily = (t: string): string => (to === null ? t : insertUnderHeading(t, this.plugin.settings.dailyHeading, dailyLine(to)));
    await this.inDaily(from.start, sameDay && to !== null, (t) => (sameDay ? this.settle(changeDaily(t, from, to), to, putDaily, "the daily note", kept) : changeDaily(t, from, null).text));
    if (!sameDay && to !== null) await this.inDaily(to.start, true, putDaily);
  }

  private async move(from: Entry, to: Entry | null, path: string | null, after: (text: string, file: TFile) => string, got = ""): Promise<void> {
    const s = this.plugin.settings;
    const kept: string[] = [];
    await this.moveDaily(from, to, kept);
    const file = this.taskFile(from, path);
    if (file) {
      await this.inTask(file, (t) => after(this.settle(changeTask(t, from, to, got), to, (x) => (to === null ? x : insertUnderHeading(x, s.taskLogHeading, taskLine(to, got), "auto-newest")), `“${file.basename}”`, kept), file));
    }
    this.tellKept(kept);
  }

  // ---------- finished work ----------

  private finishedName(t: Task): string {
    const file = this.file(t.path);
    return t.kind === "note" && file ? this.app.fileManager.generateMarkdownLink(file, dailyPath(this.app, this.plugin.settings, Date.now())) : cleanFieldText(t.title);
  }

  finished(t: Task): Undo {
    const now = stamp(Date.now());
    const name = this.finishedName(t);
    void this.run("the finished task", () => this.inDaily(now, true, (text) => insertUnderHeading(removeFinished(text, name), this.plugin.settings.dailyHeading, finishedLine(now.slice(11), name))));
    return () => this.run("the change", () => this.inDaily(now, false, (text) => removeFinished(text, name)));
  }

  reopened(t: Task): void {
    const name = this.finishedName(t);
    void this.run("the change", () => this.inDaily(stamp(Date.now()), false, (text) => removeFinished(text, name)));
  }

  /** A routine ticked without the timer. 0 takes it back. Throws when its note can't be written. */
  ticked(name: string, minutes: number): Promise<void> {
    const now = stamp(Date.now());
    const day = now.slice(0, 10);
    return this.must(async () => {
      const { ritualNotes, practice, settings } = this.plugin;
      const file = ritualNotes.find(name);
      if (!file) throw new Error(`the note of “${name}” is gone.`);
      await practice.write(file, (text) => sortTimes(tickInNote(text, settings.taskLogHeading, day, now.slice(11), minutes)));
      const own = this.routineLink(name, dailyPath(this.app, settings, stampMs(now))) || cleanFieldText(name);
      void this.run("the routine in the daily note", () => this.inDaily(now, minutes > 0, (text) => tickRitual(text, settings.dailyHeading, now.slice(11), cleanFieldText(name), minutes, own)));
    });
  }

  /** Days done and missed, consistency and time at the top of every routine's note. A note that's already right isn't touched. */
  routineSummaries(): void {
    void this.run("the routine's summary", async () => {
      const { settings, practice } = this.plugin;
      if (settings.summaryPlace === "off") return;
      const today = stamp(Date.now()).slice(0, 10);
      for (const { file, note } of practice.all()) {
        const summary = routineSummary(practice.book, note.name, today);
        const text = await this.app.vault.read(file);
        if (withRoutineSummary(text, summary) !== text) await practice.write(file, (t) => withRoutineSummary(t, summary));
      }
    });
  }

  /**
   * One time of a routine was added (from null), corrected, or deleted (to null), today or long ago.
   * Its own note is changed first; if that fails, nothing else is touched. The daily note follows.
   */
  routine(name: string, from: RoutineEntry | null, to: RoutineEntry | null): Promise<void> {
    return this.must(async () => {
      const s = this.plugin.settings;
      const title = cleanFieldText(name);
      const noon = (day: string): string => `${day} 12:00`;
      const own = (day: string): string => this.routineLink(name, dailyPath(this.app, s, stampMs(noon(day)))) || title;
      const timed = (e: RoutineEntry): Entry | null =>
        e.end === null ? null : this.entryOf({ start: `${e.day} ${e.clock}`, end: e.end, minutes: e.minutes, what: e.what, title: name, path: null, ritual: true });
      const a = from && timed(from);
      const b = to && timed(to);

      const file = this.plugin.ritualNotes.find(name);
      if (!file) throw new Error(`the note of “${name}” is gone.`);
      await this.plugin.practice.write(file, (t) => {
        let text = t;
        if (from) {
          text = from.end === null ? tickInNote(text, s.taskLogHeading, from.day, from.clock, 0) : dropTimed(text, `${from.day} ${from.clock}`);
          if (text === t) throw new Error("that time has changed meanwhile. Open the list again.");
        }
        if (!to) return text;
        return sortTimes(b ? insertUnderHeading(text, s.taskLogHeading, taskLine(b, to.got), "auto-newest") : tickInNote(text, s.taskLogHeading, to.day, to.clock, to.minutes, joinSaid(to.what, to.got)));
      });

      const kept: string[] = [];
      if (a && b) await this.moveDaily(a, b, kept);
      else {
        if (from && a) {
          await this.inDaily(a.start, false, (t) => {
            const r = changeDaily(t, a, null);
            if (r.result === "edited") kept.push("the daily note");
            return r.text;
          });
        } else if (from && !(to && !b && to.day === from.day && to.clock === from.clock)) await this.inDaily(noon(from.day), false, (t) => tickRitual(t, s.dailyHeading, from.clock, title, 0, own(from.day)));
        if (b) await this.inDaily(b.start, true, (t) => insertUnderHeading(t, s.dailyHeading, dailyLine(b)));
        else if (to) await this.inDaily(noon(to.day), true, (t) => tickRitual(t, s.dailyHeading, to.clock, title, to.minutes, own(to.day)));
      }

      this.tellKept(kept);
    });
  }

  /** Your words live in the routine's own note; the day only points to them. */
  linkRitual(name: string, day: string, file: TFile): void {
    const at = `${day} 12:00`;
    const link = this.app.fileManager.generateMarkdownLink(file, dailyPath(this.app, this.plugin.settings, stampMs(at)), `#${day}`, "note");
    const own = this.routineLink(name, dailyPath(this.app, this.plugin.settings, stampMs(at))) || cleanFieldText(name);
    void this.run("the link to your note", () => this.inDaily(at, false, (text) => linkRitualLine(text, cleanFieldText(name), link, own)));
  }

  static sessionOf(r: FocusRun, end: number, minutes: number): FocusSession {
    return { start: stamp(r.startedAt), end: stamp(end), minutes, name: r.practice ?? runLabel(r), ritual: r.practice !== null, note: r.path === null ? null : bare(r.path) };
  }

  static manual(task: Task, what: string, start: number, end: number): FocusSession {
    return { start: stamp(start), end: stamp(end), minutes: Math.round((end - start) / 60_000), name: nameOf(task.title, what), ritual: false, note: bare(task.path) };
  }
}
