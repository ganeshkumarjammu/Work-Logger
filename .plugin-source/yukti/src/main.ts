import type { DeviceStore } from "../../shared/banner";
import { oldData, otherPlugin } from "../../shared/daily";
import { ColourKeeper } from "../../shared/frame";
import { CalendarTasks } from "./calendar";
import { Notice, Plugin, TFile, TFolder, debounce, type PaneType } from "obsidian";
import { dayLogger, type HubTask, type YuktiApi, type TimeSpent } from "../../shared/api";
import { OneClock } from "../../shared/one-clock";
import { WorkOsClock, whenWorkOsStarts, workOs, workOsVault } from "../../shared/work-os";
import { TaskIndex } from "./index";
import { DayLog } from "./daylog";
import { YEAR_BLOCK, YearBlock } from "./year";
import { DAY_BLOCK, DayBlock, TimeBlock, blockDate } from "./day-block";
import { bare, nameOf, stamp, type FocusSession } from "./diary";
import { FocusLog } from "./focus-log";
import { isIdle } from "./insight";
import { cleanFieldText, currentTasks, openSteps, type Task, type TaskPatch, type Undo } from "./model";
import { FOCUS_ICON, FocusTimer, runLabel, type FocusRun } from "./focus";
import { CorrectModal, FocusPickerModal, StartFocusModal, StartRoutineModal, StopModal, openStepMenu, type StartAnswers } from "./focus-modals";
import { FocusBanner, NowBar } from "./now-bar";
import { openEntries, type MenuEntry } from "./move-menu";
import { cheer } from "../../shared/bloom";
import { routineCheer } from "./celebrate";
import { Recorder } from "./record";
import { PhoneHeader } from "./phone-header";
import { RitualNotes } from "./ritual-note";
import { entriesOf } from "./routine-file";
import { PracticeStore, moveOldRecords } from "./routine-store";
import { NewProjectModal, QuickAddModal } from "./quick-add";
import { DEFAULT_SETTINGS, YuktiSettingTab, deviceSettings, needsWorkOsSetup, parseSettings, withDevice, workOsSettings, type DeviceSettings, type YuktiSettings } from "./settings";
import { YuktiView, VIEW_TYPE } from "./view";
import { TIME_BLOCK, dueToken, formatEst, scheduledToken } from "./parse";
import { activePractices, editPlans, focusByDay, focusedMinutes, type Practice, type RoutineEntry } from "./practice-log";
import { todayIso, type Mode } from "./ui";
import type { Kind } from "./skill";
import { TaskWriter } from "./writer";

const DEVICE_KEY = "task-hub-device"; // The old name, so nothing saved is lost.
/** What this plugin was called until 1.31. */
const OLD_ID = "task-hub";
const OLD_VIEW = "task-hub-board";

/** Old notes hold blocks with the old name. They go on working. */
const namesOf = (block: string): string[] => [block, block.replace("yukti", OLD_ID)];

interface SettingsHost {
  setting?: { open(): void; openTabById(id: string): void };
}

export default class YuktiPlugin extends Plugin {
  settings: YuktiSettings = { ...DEFAULT_SETTINGS };
  index!: TaskIndex;
  writer!: TaskWriter;
  focus!: FocusTimer;
  dayLog!: DayLog;
  focusLog!: FocusLog;
  practice!: PracticeStore;
  ritualNotes!: RitualNotes;
  record!: Recorder;
  banner!: FocusBanner;
  private readonly workOsClock = new WorkOsClock(this.app);
  private readonly clock = new OneClock(this.app, () => [dayLogger(this.app), this.workOsClock], () => this.settings.oneClock);
  /** For Day Logger, if it's installed. */
  readonly api: YuktiApi = {
    version: 1,
    ownsHeader: true,
    running: () => (this.focus.run ? { label: runLabel(this.focus.run), paused: this.focus.run.pausedAt !== null } : null),
    pause: () => {
      this.focus.pause();
      return this.record.settled();
    },
    resume: async () => this.focus.resume(),
    stop: () => {
      this.focus.stop();
      return this.record.settled();
    },
    openTasks: () => this.openTasks().map((t): HubTask => ({ title: t.title, path: t.path, from: t.project ?? t.sourceName, own: t.kind === "note" })),
    addTask: (text) => this.writer.addTask(text, "none"),
    inbox: () => this.settings.inboxFile,
    colours: () => ({ frame: this.settings.frame, bar: this.settings.bar }),
    addTime: (t) => this.addTime(t),
  };
  private phoneHeader!: PhoneHeader;
  private colours!: ColourKeeper;
  private resolvedOnce = false;
  private readonly rebuildSoon = debounce(() => void this.practice.reload().then(() => this.index.rebuild()), 600, true);

  override onunload(): void {
    this.focus?.suspend();
  }

  override async onload(): Promise<void> {
    const saved: unknown = (await this.loadData()) ?? (await this.oldSettings());
    this.takeFile(saved);
    this.index = new TaskIndex(this.app, () => this.settings);
    this.writer = new TaskWriter(this.app, () => this.settings);
    this.focus = new FocusTimer(this);
    this.record = new Recorder(this);
    this.dayLog = new DayLog(this.app, () => this.settings);
    this.focusLog = new FocusLog(this.app, () => this.settings);
    this.practice = new PracticeStore(this.app, () => this.settings);
    this.ritualNotes = new RitualNotes(this);

    this.registerView(VIEW_TYPE, (leaf) => new YuktiView(leaf, this));
    for (const name of namesOf(DAY_BLOCK)) this.registerMarkdownCodeBlockProcessor(name, (source, el, ctx) => ctx.addChild(new DayBlock(el, this, blockDate(source, ctx.sourcePath), ctx.sourcePath)));
    for (const name of namesOf(TIME_BLOCK)) this.registerMarkdownCodeBlockProcessor(name, (_source, el, ctx) => ctx.addChild(new TimeBlock(el, this, ctx.sourcePath)));
    this.addRibbonIcon("kanban", "Open Yukti", () => void this.activateView());
    for (const name of namesOf(YEAR_BLOCK)) this.registerMarkdownCodeBlockProcessor(name, (source, el, ctx) => ctx.addChild(new YearBlock(el, this, source)));

    this.addCommand({ id: "open-board", name: "Open board", callback: () => void this.activateView("board") });
    this.addCommand({ id: "open-today", name: "Open Today", icon: "sun", callback: () => void this.activateView("today") });
    this.addCommand({ id: "open-calendar", name: "Open calendar", icon: "calendar", callback: () => void this.activateView("calendar") });
    this.addCommand({ id: "ritual-year", name: "Routines this year", icon: "flame", callback: () => void this.activateView("year") });
    this.addCommand({ id: "plan-tomorrow", name: "Plan tomorrow", icon: "moon", callback: () => void this.activateView("plan") });
    this.addCommand({ id: "review-old", name: "Review old tasks", icon: "archive", callback: () => void this.activateView("review") });
    this.addCommand({ id: "toggle-note", name: "Hide or show this note's checkboxes in Yukti", icon: "eye-off", checkCallback: (checking) => {
      const file = this.app.workspace.getActiveFile();
      if (!file || file.extension !== "md") return false;
      if (!checking) void this.toggleNote(file);
      return true;
    } });
    this.addCommand({ id: "quick-add", name: "Add a task", callback: () => this.openQuickAdd() });
    this.addCommand({ id: "rescan", name: "Rescan vault", callback: () => void this.index.rebuild() });
    this.addCommand({ id: "go-to-current", name: "Go to current task", callback: () => void this.goToCurrent() });
    this.addCommand({ id: "new-project", name: "New project", icon: "folder-plus", callback: () => this.openNewProject() });
    this.addCommand({ id: "focus-on-task", name: "Focus on a task…", icon: FOCUS_ICON, callback: () => this.openFocusPicker() });
    this.addSettingTab(new YuktiSettingTab(this.app, this));
    this.addCommand({ id: "start-focus", name: "Start focus on current task", icon: FOCUS_ICON, callback: () => this.startFocus() });
    this.addCommand({ id: "stop-focus", name: "Stop focus", checkCallback: (checking) => {
      if (!this.focus.run) return false;
      if (!checking) this.openStop();
      return true;
    } });
    this.addCommand({ id: "pause-focus", name: "Pause or resume focus", icon: "pause", checkCallback: (checking) => {
      if (!this.focus.run) return false;
      if (!checking) this.togglePause();
      return true;
    } });
    new NowBar(this);
    new CalendarTasks(this);
    this.colours = new ColourKeeper(this, () => this.settings);
    this.colours.show();
    this.banner = new FocusBanner(this);
    this.phoneHeader = new PhoneHeader(this);
    const focusRibbon = this.addRibbonIcon(FOCUS_ICON, "Focus", () => this.toggleFocus(focusRibbon));
    let was = false;
    this.register(this.focus.onChange(() => {
      const on = this.focus.run !== null;
      if (was && !on) this.clock.offer(() => this.focus.run === null);
      was = on;
    }));
    this.registerEvent(whenWorkOsStarts(this.app, () => {
      const run = this.focus.run;
      if (!this.settings.oneClock || run === null || run.pausedAt !== null) return null;
      this.focus.pause();
      return runLabel(run);
    }));
    this.register(this.focus.onChange(() => focusRibbon.toggleClass("is-active", this.focus.run !== null)));

    this.registerEvent(this.app.metadataCache.on("changed", (file) => {
      if (file.path === this.dayLog.path()) void this.dayLog.reload();
      if (file.path === this.focusLog.path()) void this.focusLog.reload().then(() => this.index.touch());
      if (this.practice.owns(file)) void this.practice.update(file).then(() => {
        this.record.routineSummaries();
        this.index.touch();
      });
      void this.index.update(file);
    }));
    this.registerEvent(
      this.app.metadataCache.on("resolved", () => {
        if (this.resolvedOnce) return;
        this.resolvedOnce = true;
        void this.index.rebuild();
      }),
    );
    this.registerEvent(this.app.vault.on("delete", (file) => {
      this.index.remove(file.path);
      if (this.practice.drop(file.path)) this.index.touch();
    }));
    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.index.remove(oldPath);
        const had = this.practice.drop(oldPath);
        if (!(file instanceof TFile)) return;
        void this.index.update(file);
        if (had || this.practice.owns(file)) void this.practice.update(file).then(() => this.index.touch());
      }),
    );
    this.app.workspace.onLayoutReady(() => {
      // A tab left open under the old name.
      if (otherPlugin(this.app, OLD_ID) === undefined) for (const leaf of this.app.workspace.getLeavesOfType(OLD_VIEW)) void leaf.setViewState({ type: VIEW_TYPE });
      const wos = needsWorkOsSetup(saved) ? workOsVault(this.app) : null;
      if (wos) {
        this.settings = workOsSettings(wos, saved);
        void this.saveSettings();
        new Notice("Yukti is set up for this Work OS vault. Settings → Yukti to change it.", 8000);
      }
      void Promise.all([this.dayLog.reload(), this.focusLog.reload(), this.practice.reload()]).then(() => moveOldRecords(this)).then(() => {
        this.record.routineSummaries();
        return this.index.rebuild();
      });
      // A day that ends without a routine is a missed one, so its note is counted again.
      let day = stamp(Date.now()).slice(0, 10);
      this.registerInterval(window.setInterval(() => {
        const now = stamp(Date.now()).slice(0, 10);
        if (now === day) return;
        day = now;
        this.record.routineSummaries();
      }, 60_000));
      this.focus.restore();
    });
  }

  /** Nothing running: start. Running: a small menu under the button. */
  toggleFocus(at: HTMLElement): void {
    if (this.focus.run) openEntries(at, this.focusEntries(at));
    else this.startFocus();
  }

  /** What you can do with the running focus, the same everywhere. */
  focusEntries(at: HTMLElement): MenuEntry[] {
    const run = this.focus.run;
    if (!run) return [];
    return [
      run.pausedAt === null ? { title: "Pause", icon: "pause", run: () => this.togglePause() } : { title: "Resume", icon: "play", run: () => this.togglePause() },
      ...(run.practice === null ? [{ title: "Change step…", icon: "list-tree", run: () => openStepMenu(this, at) }] : []),
      ...(run.pausedAt === null ? [{ title: "Correct the start or reminder…", icon: "pencil", run: () => this.openCorrect() }] : []),
      { title: "Stop", icon: "square", run: () => this.openStop() },
    ];
  }

  togglePause(): void {
    const run = this.focus.run;
    if (run === null) return;
    if (run.pausedAt === null) this.focus.pause();
    else void this.clock.clear(runLabel(run)).then((free) => (free ? this.focus.resume() : undefined));
  }

  /** Stopping asks for the end and what got done. Paused time is already saved, so then it simply ends. */
  openStop(): void {
    const run = this.focus.run;
    if (!run) return;
    if (run.pausedAt !== null) {
      this.focus.stop();
      void this.cheerStop(run, run.banked);
    }
    else new StopModal(this, run).open();
  }

  /** Stopping the timer is an end too, so it's rewarded: the routine's run of days, or how far today's focus got. Under a minute, nothing is claimed. */
  async cheerStop(run: FocusRun, minutes: number): Promise<void> {
    if (!this.settings.celebrate || minutes < 1) return;
    await this.record.settled();
    const today = todayIso();
    const { book } = this.practice;
    const p = run.practice === null ? null : activePractices(book, today).find((x) => x.name === run.practice);
    if (p) {
      cheer(activeDocument, null, routineCheer(book, p, today, minutes));
      return;
    }
    const total = focusedMinutes(book, this.focusDays(), today, today);
    const part = (n: number): number => Math.min(1, Math.max(0, n / this.settings.dailyMinutes));
    const full = part(total) === 1 && part(total - minutes) < 1;
    cheer(activeDocument, null, {
      head: `${formatEst(minutes)} focused`, what: run.what || run.title,
      note: full ? "That's all the time you had for today" : total > minutes ? `${formatEst(total)} today` : run.why ? `For: ${run.why}` : "", from: part(total - minutes), to: part(total), big: full,
    });
  }

  openCorrect(): void {
    const run = this.focus.run;
    if (run && run.pausedAt === null) new CorrectModal(this, run).open();
  }

  /** What the settings file holds now. The device's own part stays as it was found, so the file never changes for it. */
  private inFile = "";
  private fileDevice: DeviceSettings = deviceSettings(DEFAULT_SETTINGS);

  /** The settings from when it was called Task Hub, taken over once. Another plugin has that name too, so the content is checked. */
  private async oldSettings(): Promise<unknown> {
    const old = await oldData(this.app, OLD_ID, ["focusLogFile", "projectsFolder"]);
    if (old !== null) await this.saveData(old);
    return old;
  }

  private takeFile(saved: unknown): void {
    const file = parseSettings(saved);
    this.fileDevice = deviceSettings(file);
    this.inFile = saved === null ? "" : JSON.stringify(file);
    this.settings = withDevice(file, (this.app as DeviceStore).loadLocalStorage?.(DEVICE_KEY));
  }

  /** A sync brought new settings while Obsidian was open: use them, or the next save would undo them. */
  override async onExternalSettingsChange(): Promise<void> {
    this.takeFile(await this.loadData());
    this.showSettings();
  }

  async saveSettings(): Promise<void> {
    await this.saveStats();
    this.showSettings();
  }

  private showSettings(): void {
    this.phoneHeader.sync();
    this.colours.show();
    this.banner.render();
    this.rebuildSoon();
  }

  openNewProject(onCreated?: (name: string) => void): void {
    new NewProjectModal(this.app, async (p) => {
      const file = await this.writer.createProject(p);
      const name = file.parent?.name ?? file.basename;
      // Let the index see the new folder before the caller shows it.
      await this.index.update(file);
      onCreated?.(name);
    }).open();
  }

  openFocusPicker(): void {
    this.pickTask((t) => this.focusOn(t));
  }

  private openTasks(): Task[] {
    const rank = (t: Task): number => (t.status === "doing" ? 0 : t.status === "now" ? 1 : t.status === "open" ? 2 : 3);
    return this.index.tasks().filter((t) => t.status !== "done" && t.status !== "cancelled").sort((a, b) => rank(a) - rank(b));
  }

  /** Time from Day Logger. It has written its own lines in your notes, so only the totals change here. */
  private async addTime(t: TimeSpent): Promise<boolean> {
    const task = this.index.tasks().find((x) => x.path === t.task.path && (t.task.own ? x.kind === "note" : x.title === t.task.title));
    if (!task || t.minutes < 1) return false;
    await this.record.counted(task, { start: t.start, end: t.end, minutes: t.minutes, name: nameOf(task.title, t.what === task.title ? "" : t.what), ritual: false, note: bare(task.path) });
    await this.writer.apply(this.fresh(task), { addSpent: t.minutes });
    this.index.touch();
    return true;
  }

  /** Choose any open task: the ones chosen for now first. */
  pickTask(onPick: (t: Task) => void): void {
    const open = this.openTasks();
    if (open.length === 0) {
      new Notice("No open tasks to focus on. Add one first.");
      return;
    }
    new FocusPickerModal(this.app, open, onPick).open();
  }

  /** Opens the Start window for this task. Nothing changes until you press Start. */
  focusOn(task: Task): void {
    if (task.status === "done" || task.status === "cancelled") {
      new Notice("That task is closed. Reopen it to focus on it.");
      return;
    }
    new StartFocusModal(this, task, (a) => this.beginFocus(a)).open();
  }

  /** The task as it is now: its line may have moved while a window was open. */
  private fresh(task: Task): Task {
    const all = this.index.tasks();
    return all.find((t) => t.id === task.id && t.title === task.title) ?? all.find((t) => t.path === task.path && t.title === task.title) ?? task;
  }

  /**
   * Makes this task the one you're on: it goes In progress, a task you were working on steps back to Do now
   * (one that was only labelled In progress goes back to Open). A run on another task is stopped and saved first.
   */
  async beginFocus(a: StartAnswers): Promise<void> {
    if (a.endsAt !== null && a.endsAt <= Date.now()) {
      const session = Recorder.manual(a.task, a.what, a.startedAt, a.endsAt);
      if (session.minutes < 1) throw new Error("that's less than a minute.");
      if (a.addStep) await this.writer.addSubtask(this.fresh(a.task), a.what);
      await this.changeSession(a.task, null, session, a.why);
      new Notice(`Saved: ${session.name}`);
      return;
    }
    if (!(await this.clock.clear(a.task.title))) throw new Error("the other timer is still running.");
    if (this.focus.run) this.focus.stop();
    for (const t of currentTasks(this.index.tasks())) {
      if (t.id !== a.task.id) await this.apply(t, { status: isIdle(t) ? "open" : "now" });
    }
    await this.apply(this.fresh(a.task), { ...(a.task.status !== "doing" ? { status: "doing" as const } : {}), ...(a.task.why !== a.why ? { why: a.why } : {}) });
    if (a.addStep) await this.writer.addSubtask(this.fresh(a.task), a.what, "doing");
    else if (a.what) await this.markStep(this.fresh(a.task), a.what);
    this.focus.start({ title: a.task.title, path: a.task.path, project: a.task.project, practice: null, what: a.what, why: a.why, intention: a.intention, threat: a.threat, remind: a.remind, startedAt: a.startedAt, endsAt: a.endsAt });
  }

  /** The step you're on is the only one marked In progress. */
  private async markStep(task: Task, what: string): Promise<void> {
    for (const s of openSteps(task.subtasks)) {
      const on = cleanFieldText(s.name) === what;
      if (on !== (s.node.status === "doing")) {
        if (on || s.node.status === "doing") await this.writer.setSubtaskStatus(task.path, s.node.line, s.node.raw, on ? "doing" : "open", true);
      }
    }
  }

  async goToStep(what: string): Promise<void> {
    const task = this.focusedTask();
    this.focus.changeStep(what);
    if (task) await this.markStep(task, what);
  }

  /** Its purpose is already written, so it only asks what you'll do. */
  focusOnPractice(p: Practice): void {
    new StartRoutineModal(this, p).open();
  }

  async beginPractice(p: Practice, what: string, remind: number): Promise<void> {
    if (!(await this.clock.clear(p.name))) return;
    if (this.focus.run) this.focus.stop();
    await this.ritualNotes.make(p);
    this.focus.start({ title: p.name, path: null, project: null, practice: p.name, what, why: p.why, intention: "", threat: "", remind });
    this.record.routineSummaries();
  }

  /** The task the timer belongs to. If its line was reworded meanwhile, the one In progress in the same note is meant. */
  focusedTask(run: FocusRun | null = this.focus.run): Task | null {
    if (run === null || run.practice !== null) return null;
    const all = this.index.tasks();
    const here = run.path === null ? all : all.filter((t) => t.path === run.path);
    const same = here.filter((t) => t.title === run.title);
    const doing = here.filter((t) => t.status === "doing");
    return same.find((t) => t.status === "doing") ?? same[0] ?? (run.path !== null && doing.length === 1 ? (doing[0] ?? null) : null);
  }

  /** Every change to a task goes through here, so focus time is always logged with it, in one edit. */
  async apply(asked: Task, patch: TaskPatch): Promise<Undo | null> {
    const leaving = patch.status !== undefined && patch.status !== "doing" && this.focusedTask()?.id === asked.id;
    const addSpent = (patch.addSpent ?? 0) + (leaving ? this.focus.stop({ log: false }) : 0);
    const undo = await this.writer.apply(asked, addSpent > 0 ? { ...patch, addSpent } : patch);
    if (!undo || patch.status === undefined || patch.status === asked.status) return undo;
    if (asked.status === "done") {
      this.record.reopened(asked);
      return undo;
    }
    if (patch.status !== "done") return undo;
    // Work OS finishes a task its own way too: ticks its line in the project's list and counts it for the week.
    if (asked.kind === "note" && this.settings.noteVocab === "workos") await workOs(this.app)?.finish(asked.path);
    const unwrite = this.record.finished(asked);
    return async () => {
      await unwrite();
      await undo();
    };
  }

  /** One finished stretch of focus: into the logs, your notes, and the task's or routine's total. Under a minute, it leaves no trace. */
  saveStretch(run: FocusRun, end: number, minutes: number, log: boolean, got: string): void {
    const task = this.focusedTask(run);
    const session = minutes > 0 ? Recorder.sessionOf({ ...run, path: task?.path ?? run.path }, end, minutes) : null;
    void this.record
      .finish(run, session, got, async () => {
        if (!session) return;
        if (session.ritual) return;
        await this.focusLog.add(session);
      })
      .then(() => (log && minutes > 0 ? this.logFocus(run, minutes) : undefined))
      .then(() => (session && run.practice !== null ? this.ritualNotes.relink(run.practice, session.start.slice(0, 10)) : undefined))
      .then(() => this.index.touch())
      .catch((e: unknown) => new Notice(`Could not save ${minutes} min: ${e instanceof Error ? e.message : String(e)}`, 0));
  }

  /** Minutes focused on tasks, day by day. Nothing extra is written for it. */
  focusDays(): { date: string; focus: number }[] {
    return focusByDay(this.focusLog.sessions, this.dayLog.entries);
  }

  /** Task times from the Focus Log and routine times from their own notes, together. */
  timeline(): FocusSession[] {
    return [...this.focusLog.sessions.filter((s) => !s.ritual), ...this.practice.timed];
  }

  /** Makes its note, with the plan in it. `kind` null = just tick it. */
  async addRoutine(p: Practice, kind: { kind: Kind; test: string } | null = null): Promise<void> {
    if (activePractices(this.practice.book, todayIso()).some((x) => x.name === p.name)) throw new Error(`you already have “${p.name}”. Choose another name.`);
    const file = await this.ritualNotes.make(p);
    if (this.practice.find(p.name)?.file !== file) throw new Error(`“${file.path}” belongs to something else. Choose another name.`);
    await this.ritualNotes.plans(p.name, (all) => [...all, p]);
    if (kind !== null) await this.ritualNotes.setKind(p, kind.kind, kind.test);
    this.record.routineSummaries();
    new Notice(`Its note is ready: ${file.path}`);
  }

  /** Every time a routine was done, newest first. */
  async routineEntries(name: string): Promise<RoutineEntry[]> {
    const known = this.practice.find(name);
    if (known) await this.practice.update(known.file);
    const now = this.practice.find(name);
    return now ? entriesOf(now.note) : [];
  }

  /** Adds (from null), corrects or deletes (to null) one time of a routine. Its note is changed, and the daily note follows. */
  async changeRoutine(p: Practice, from: RoutineEntry | null, to: RoutineEntry | null): Promise<void> {
    await this.record.settled();
    const before = await this.routineEntries(p.name);
    const old = from ? (before.find((e) => e.day === from.day && e.clock === from.clock && e.end === from.end) ?? null) : null;
    if (from && !old) throw new Error("that time has changed meanwhile. Open the list again.");
    const rest = before.filter((e) => e !== old);
    if (to?.end === null && rest.some((e) => e.end === null && e.day === to.day)) throw new Error("that day is already ticked. Edit it in the list.");
    if (to && to.end !== null && rest.some((e) => e.end !== null && e.day === to.day && e.clock === to.clock)) throw new Error("there's already a time with that start. Edit it in the list.");
    if (to) await this.ritualNotes.make(p);
    await this.record.routine(p.name, old, to);
    if (to) await this.ritualNotes.relink(p.name, to.day);
    this.record.routineSummaries();
    this.index.touch();
  }

  /** Not done on this day after all: every time of it goes. Returns the way back. */
  async clearRoutineDay(p: Practice, day: string): Promise<() => Promise<void>> {
    const gone = (await this.routineEntries(p.name)).filter((e) => e.day === day);
    for (const e of gone) await this.changeRoutine(p, e, null);
    return async () => {
      for (const e of [...gone].reverse()) await this.changeRoutine(p, null, e);
    };
  }

  /** The name, the days, the goal or the reason of a routine. Its history stays with it. */
  async editRoutine(from: Practice, to: Practice, always: boolean): Promise<void> {
    if (from.name !== to.name) {
      if (this.focus.run?.practice === from.name) throw new Error("its timer is running. Stop it first.");
      if (this.practice.book.practices.some((p) => p.name === to.name) || this.practice.book.sessions.some((s) => s.name === to.name) || this.ritualNotes.taken(from.name, to.name)) throw new Error(`you already have “${to.name}”. Choose another name.`);
    }
    await this.record.settled();
    const plans = this.practice.find(from.name)?.note.plans ?? [];
    await this.ritualNotes.retitle(from, to, editPlans(plans, from, to, todayIso(), always));
    this.record.routineSummaries();
    this.index.touch();
  }

  /** Adds, corrects (from → to) or deletes one of a task's sessions, and keeps the notes and every total in step. */
  async changeSession(task: Task, from: FocusSession | null, to: FocusSession | null, why?: string): Promise<void> {
    // Checked first: if the log's line has changed, nothing else is touched.
    if (from) await this.focusLog.replace(from, to);
    const change = (to?.minutes ?? 0) - (from?.minutes ?? 0);
    await this.record.change(why === undefined ? task : { ...task, why }, from, to, async () => {
      if (!from && to) await this.focusLog.add(to);
    });
    if (change !== 0 || why !== undefined) await this.writer.apply(this.fresh(task), { ...(change !== 0 ? { addSpent: change } : {}), ...(why !== undefined && why !== task.why ? { why } : {}) });
    this.index.touch();
  }

  /** Where a finished stretch's minutes go: a task's total. A routine's note already has them. */
  private async logFocus(run: FocusRun, minutes: number): Promise<void> {
    if (run.practice !== null) {
      this.record.routineSummaries();
      return;
    }
    const task = this.focusedTask(run);
    if (task) await this.writer.apply(task, { addSpent: minutes });
  }

  /** The task with the day to do it; "" is no day. */
  onDayText(text: string, day: string): string {
    return day === "" ? text : `${text} ${scheduledToken(day, this.settings.fieldFormat)}`;
  }

  /** One line in the quick-add file, already dated. */
  async addForDay(text: string, day: string): Promise<void> {
    await this.writer.addTask(this.onDayText(text, day), "none");
  }

  /** From the calendar: a task planned for the day, a task due that day, or a goal. */
  async addOnDay(text: string, day: string, as: "do" | "due" | "goal"): Promise<void> {
    if (as === "goal") await this.writer.addGoal(text, day);
    else if (as === "do") await this.addForDay(text, day);
    else await this.writer.addTask(`${text} ${dueToken(day, this.settings.fieldFormat)}`, "none");
  }

  private async toggleNote(file: TFile): Promise<void> {
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter as Record<string, unknown> | undefined;
    const hide = fm?.["tasks"] !== false;
    await this.writer.setNoteIgnored(file.path, hide);
    new Notice(hide ? "Yukti now ignores this note's checkboxes." : "Yukti shows this note's checkboxes again.");
  }

  openQuickAdd(defaultProject: string | null = null): void {
    const projects = this.index.projects();
    new QuickAddModal(this.app, projects.map((p) => p.name), this.settings.newTaskAs, async (task) => {
      if (task.kind === "line") {
        const suffix = task.deadline ? ` ${dueToken(task.deadline, this.settings.fieldFormat)}` : "";
        await this.writer.addTask(`${this.onDayText(task.text, task.scheduled ?? "")}${suffix}${task.project ? ` [project:: [[${task.project}]]]` : ""}`, task.priority);
        return;
      }
      // A project that is a folder gets the note inside it; otherwise the no-project tasks folder.
      const root = this.settings.projectsFolder;
      const folderPath = task.project && root ? `${root}/${task.project}` : null;
      const folder = folderPath && this.app.vault.getAbstractFileByPath(folderPath) instanceof TFolder ? folderPath : null;
      const file = await this.writer.addTaskNote(task, folder);
      await this.app.workspace.getLeaf("tab").openFile(file);
    }, defaultProject).open();
  }

  openSettings(): void {
    const host = this.app as unknown as SettingsHost;
    host.setting?.open();
    host.setting?.openTabById(this.manifest.id);
  }

  /** Starts on the task In progress; with none, asks which. */
  startFocus(): void {
    if (this.focus.run) {
      new Notice("Focus is already running. Stop it first.");
      return;
    }
    const first = currentTasks(this.index.tasks())[0];
    if (first) this.focusOn(first);
    else this.openFocusPicker();
  }

  /** Saves without rescanning the vault. The file is written only when a real setting changed. */
  async saveStats(): Promise<void> {
    (this.app as DeviceStore).saveLocalStorage?.(DEVICE_KEY, deviceSettings(this.settings));
    const file: YuktiSettings = { ...this.settings, ...this.fileDevice };
    const text = JSON.stringify(file);
    if (text === this.inFile) return;
    this.inFile = text;
    await this.saveData(file);
  }

  async goToCurrent(): Promise<void> {
    const first = this.focusedTask() ?? currentTasks(this.index.tasks())[0];
    if (first) await this.openTask(first, false);
    else new Notice("Nothing in progress. Set a task to In progress ( - [/] ) to make it current.");
  }

  /** Opens the note at the task's line. `false` = reuse a tab; a mod-click passes true / a pane type. */
  async openTask(task: Task, pane: PaneType | boolean): Promise<void> {
    await this.openPath(task.path, task.kind === "inline" ? task.line : -1, pane);
  }

  async openPath(path: string, line: number, pane: PaneType | boolean): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      new Notice("Yukti: that note no longer exists.");
      return;
    }
    const leaf = this.app.workspace.getLeaf(pane === false ? "tab" : pane);
    await leaf.openFile(file, line >= 0 ? { eState: { line } } : {});
  }

  async activateView(mode?: Mode): Promise<void> {
    const { workspace } = this.app;
    const existing = workspace.getLeavesOfType(VIEW_TYPE)[0];
    const leaf = existing ?? workspace.getLeaf("tab");
    if (!existing) await leaf.setViewState({ type: VIEW_TYPE, active: true });
    await workspace.revealLeaf(leaf);
    if (mode && leaf.view instanceof YuktiView) leaf.view.go(mode);
  }
}
