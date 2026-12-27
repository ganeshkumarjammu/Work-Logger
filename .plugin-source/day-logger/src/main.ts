import { ItemView, Menu, Notice, Platform, Plugin, TFile, setIcon, setTooltip } from "obsidian";
import { yukti, type DayLoggerApi, type HeaderEntry } from "../../shared/api";
import { Banner, type BannerPlace } from "../../shared/banner";
import { clockOf, duration, ticking } from "../../shared/clock";
import { getDailyNote, oldData } from "../../shared/daily";
import { ColourKeeper } from "../../shared/frame";
import { OneClock } from "../../shared/one-clock";
import { WorkOsClock, whenWorkOsStarts, workOsVault } from "../../shared/work-os";
import { insertUnderHeading, type LogOrder } from "../../shared/sections";
import { KIND_INFO, parseData, type Data, type Kind, type Session, type Settings, type Target } from "./data";
import { keepTypingInSight } from "../../shared/phone";
import { finishLine, formatLine, noteLine, notes, oneLine, saidOf, type Parts } from "./lines";
import { CorrectModal, LogModal, PickModal, RemindModal, StartModal, StopModal, type Deps, type LogInput, type StartInput, type Where } from "./modals";
import { addEntry, choices, closeEntry } from "./notes";
import { DayLoggerSettings } from "./settings";

const RUNNING = "running";
/** A reminder answered later than this means you were probably away. */
const LATE_MS = 5 * 60_000;

const pad = (n: number): string => String(n).padStart(2, "0");
const clock = (d: Date): string => clockOf(d.getTime());
const stamp = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${clock(d)}`;
const minutes = (from: Date, to: Date): number => Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

export default class DayLoggerPlugin extends Plugin {
  private data: Data = parseData(null);
  private banner!: Banner;
  private colours!: ColourKeeper;
  private ribbon!: HTMLElement;
  private status!: HTMLElement;
  private readonly header = new Map<ItemView, HTMLElement>();
  private asking = false;
  private readonly workOsClock = new WorkOsClock(this.app);
  private readonly oneClock = new OneClock(this.app, () => [yukti(this.app), this.workOsClock], () => this.settings.oneClock);

  /** For Yukti, if it's installed. */
  readonly api: DayLoggerApi = {
    version: 1,
    headerEntries: () => this.headerEntries(),
    running: () => (this.session ? { label: this.session.title, paused: this.session.pausedAt !== null } : null),
    pause: () => this.pause(),
    resume: () => this.resume(),
    stop: () => this.stop(),
  };

  get settings(): Settings {
    return this.data.settings;
  }
  get session(): Session | null {
    return this.data.session;
  }

  override async onload(): Promise<void> {
    // Its id was focus-logger until 2.7: the settings and a running timer are taken over once.
    const mine: unknown = await this.loadData();
    const saved = mine ?? (await oldData(this.app, "focus-logger", ["settings"]));
    if ((mine ?? null) === null && saved !== null) await this.saveData(saved);
    this.data = parseData(saved);
    keepTypingInSight(this);
    this.addSettingTab(new DayLoggerSettings(this.app, this));
    this.registerEvent(whenWorkOsStarts(this.app, () => {
      const s = this.session;
      if (!this.settings.oneClock || !s || s.pausedAt !== null) return null;
      void this.pause();
      return s.title;
    }));
    this.ribbon = this.addRibbonIcon("play", "Start the timer", () => this.toggle());
    this.addRibbonIcon("notebook-pen", "Log something", () => this.openLog("activity"));

    // The ids are the old ones, so your own hotkeys keep working.
    this.addCommand({ id: "log-activity", name: "Log an activity", icon: "notebook-pen", hotkeys: [{ modifiers: ["Mod", "Alt"], key: "L" }], callback: () => this.openLog("activity") });
    this.addCommand({ id: "log-idea", name: "Log an idea", icon: "lightbulb", callback: () => this.openLog("idea") });
    this.addCommand({ id: "log-thought", name: "Log a thought", icon: "message-circle", callback: () => this.openLog("thought") });
    this.addCommand({ id: "log-lesson", name: "Log a lesson", icon: "graduation-cap", callback: () => this.openLog("lesson") });
    this.addCommand({ id: "toggle-focus", name: "Start or stop the timer", icon: "play", hotkeys: [{ modifiers: ["Mod", "Alt"], key: "F" }], callback: () => this.toggle() });
    this.addCommand({ id: "quick-start-last-task", name: "Start the timer on the last task", icon: "play", hotkeys: [{ modifiers: ["Mod", "Alt", "Shift"], key: "F" }], callback: () => this.quickStart() });
    this.whenRunning("pause-timer", "Pause or resume the timer", "pause", () => this.togglePause());
    this.whenRunning("stop-focus", "Stop the timer", "square", () => this.openStop());
    this.whenRunning("change-task-file", "Change the timer's task", "file-symlink", () => this.openChangeTask());
    this.addCommand({ id: "start-focus", name: "Start the timer", icon: "play", checkCallback: (checking) => {
      if (this.session) return false;
      if (!checking) this.openStart();
      return true;
    } });

    this.status = this.addStatusBarItem();
    this.status.addClass("dl-status", "mod-clickable");
    this.status.setAttr("role", "button");
    this.status.setAttr("tabindex", "0");
    this.registerDomEvent(this.status, "click", () => this.openMenu(this.status));
    this.registerDomEvent(this.status, "keydown", (e: KeyboardEvent) => {
      if (e.key !== "Enter" && e.key !== " ") return;
      e.preventDefault();
      this.openMenu(this.status);
    });

    this.banner = new Banner(this.app, "Timer running");
    this.register(() => this.banner.remove());
    this.registerInterval(window.setInterval(() => this.tick(), 1000));
    this.colours = new ColourKeeper(this, () => (yukti(this.app)?.colours ? null : this.settings));
    this.app.workspace.onLayoutReady(() => {
      this.colours.show();
      const wos = saved === null || saved === undefined ? workOsVault(this.app) : null;
      // A Work OS vault: the same heading and minutes, so its totals count these lines too.
      if (wos) void this.change({ dailyHeading: wos.logHeading, taskHeading: wos.logHeading, timeStyle: "plain", minsField: true });
      this.paint();
    });
    // The bar goes along to the note you open.
    this.registerEvent(this.app.workspace.on("active-leaf-change", () => this.paint()));
    this.registerEvent(this.app.workspace.on("layout-change", () => this.paint()));
    if (Platform.isMobile) {
      const sync = (): void => this.syncHeader();
      this.app.workspace.onLayoutReady(sync);
      this.registerEvent(this.app.workspace.on("layout-change", sync));
      this.registerEvent(this.app.workspace.on("active-leaf-change", sync));
      this.register(() => this.clearHeader());
    }
    this.registerEvent(this.app.vault.on("rename", (file, old) => void this.renamed(old, file.path)));
    this.paint();
  }

  private whenRunning(id: string, name: string, icon: string, run: () => void): void {
    this.addCommand({ id, name, icon, checkCallback: (checking) => {
      if (!this.session) return false;
      if (!checking) run();
      return true;
    } });
  }

  // ---------- saving ----------

  private persist(): Promise<void> {
    return this.saveData(this.data);
  }

  async change(patch: Partial<Settings>): Promise<void> {
    this.data = { ...this.data, settings: { ...this.settings, ...patch } };
    await this.persist();
    this.colours.show();
    this.paint();
  }

  private async setSession(session: Session | null): Promise<void> {
    this.data = { ...this.data, session };
    await this.persist();
    this.paint();
  }

  private async renamed(old: string, now: string): Promise<void> {
    const s = this.session;
    const swap = (p: string): string => (p === old ? now : p);
    if (this.settings.lastTaskPath !== old && !(s && (s.target?.path === old || s.dailyPath === old || s.visited.includes(old)))) return;
    this.data = {
      settings: { ...this.settings, lastTaskPath: swap(this.settings.lastTaskPath) },
      session: s && { ...s, target: s.target && { ...s.target, path: swap(s.target.path) }, dailyPath: s.dailyPath && swap(s.dailyPath), visited: s.visited.map(swap) },
    };
    await this.persist();
  }

  // ---------- windows ----------

  private toggle(): void {
    if (this.session) this.openStop();
    else this.openStart();
  }

  private deps(): Deps {
    const last = this.file(this.settings.lastTaskPath);
    return {
      target: last ? { path: last.path, title: last.basename, own: true } : null,
      saveTo: this.settings.saveTo,
      choose: (onPick) => new PickModal(this.app, choices(this.app, this.settings), onPick).open(),
    };
  }

  private async remember(w: Where): Promise<void> {
    // A checkbox is done once; only a note is worth offering again.
    await this.change({ lastTaskPath: w.target?.own ? w.target.path : "", saveTo: w.saveTo });
  }

  openLog(kind: Kind): void {
    const hub = this.settings.offerAddTask ? yukti(this.app) : null;
    const inbox = hub === null ? "" : hub.inbox?.() ?? "Yukti's inbox note";
    new LogModal(this.app, kind, this.deps(), async (i) => {
      await this.log(i);
      if (i.kind === "activity") await this.remember(i);
    }, hub === null ? null : { inbox, add: (text) => hub.addTask(oneLine(text)) }).open();
  }

  private openStart(): void {
    if (this.session) {
      new Notice(`The timer is already on: ${this.session.title}`);
      return;
    }
    new StartModal(this.app, this.deps(), this.settings.remind, async (i) => {
      await this.start(i);
      await this.remember(i);
    }).open();
  }

  /** One key: the last task, no window. */
  private quickStart(): void {
    const { target, saveTo } = this.deps();
    if (this.session || !target) {
      this.openStart();
      return;
    }
    this.start({ title: target.title, why: "", details: "", target, saveTo, startedAt: new Date(), endsAt: null, remind: this.settings.remind }).catch((e: unknown) => this.fail("Could not start", e));
  }

  private openStop(missed: number | null = null): void {
    const s = this.session;
    if (!s) return;
    if (s.pausedAt !== null) {
      this.stop().catch((e: unknown) => this.fail("Could not stop", e));
      return;
    }
    new StopModal(this.app, s, missed, { onStop: (a, b, outcome) => this.stop(a, b, outcome), onChangeTask: () => this.openChangeTask() }).open();
  }

  private openChangeTask(): void {
    this.deps().choose((t) => void this.switchTask(t).catch((e: unknown) => this.fail("Could not change the task", e)));
  }

  private openCorrect(): void {
    const s = this.session;
    if (s && s.pausedAt === null) new CorrectModal(this.app, s, (to) => this.correct(to)).open();
  }

  private togglePause(): void {
    (this.session?.pausedAt === null ? this.pause() : this.resume()).catch((e: unknown) => this.fail("Could not do that", e));
  }

  private openMenu(at: HTMLElement): void {
    const s = this.session;
    const menu = new Menu();
    const add = (title: string, icon: string, run: () => void): void => void menu.addItem((i) => i.setTitle(title).setIcon(icon).onClick(run));
    if (s) {
      add(s.pausedAt === null ? "Pause" : "Resume", s.pausedAt === null ? "pause" : "play", () => this.togglePause());
      if (s.pausedAt === null) {
        add("Correct the start or reminder…", "pencil", () => this.openCorrect());
        add("Change task…", "file-symlink", () => this.openChangeTask());
      }
      add("Stop…", "square", () => this.openStop());
    } else add("Start the timer…", "play", () => this.openStart());
    menu.addSeparator();
    add("Log something…", "notebook-pen", () => this.openLog("activity"));
    const r = at.getBoundingClientRect();
    menu.showAtPosition({ x: r.left, y: r.top });
  }

  private fail(what: string, e: unknown): void {
    new Notice(`${what}: ${e instanceof Error ? e.message : String(e)}`, 0);
  }

  // ---------- writing ----------

  private file(path: string | null): TFile | null {
    const f = path ? this.app.vault.getAbstractFileByPath(path) : null;
    return f instanceof TFile ? f : null;
  }

  private daily(at: Date): Promise<TFile> {
    return getDailyNote(this.app, this.settings, at.getTime());
  }

  private links(paths: readonly string[], from: string): string {
    return paths.map((p) => this.file(p)).filter((f): f is TFile => f !== null && f.path !== from).map((f) => this.app.fileManager.generateMarkdownLink(f, from)).join(", ");
  }

  private headingFor(kind: Kind): string {
    return this.settings.places[kind].heading || this.settings.dailyHeading;
  }

  /** The note a log is kept in: a note you attached, never a checkbox's shared one. */
  private logNote(t: Target | null): TFile | null {
    return t?.own ? this.file(t.path) : null;
  }

  /** Yukti writes newest first. A list that already has an order keeps it. */
  private taskOrder(): LogOrder {
    return yukti(this.app) ? "auto-newest" : "auto-oldest";
  }

  private line(p: Parts): string {
    const tag = this.settings.places.activity.tag;
    return `${formatLine(this.settings, p)}${tag && !p.running ? ` #${tag}` : ""}`;
  }

  private put(file: TFile, heading: string, line: string, order: LogOrder = "oldest"): Promise<string> {
    return this.app.vault.process(file, (t) => insertUnderHeading(t, heading, line, order));
  }

  /** The time also goes to the task in Yukti, if it is one. */
  private async count(t: Target | null, from: Date, to: Date, what: string): Promise<void> {
    const mins = minutes(from, to);
    if (!t || mins < 1 || !this.settings.countInTask) return;
    try {
      await yukti(this.app)?.addTime({ task: t, start: stamp(from), end: stamp(to), minutes: mins, what });
    } catch (e) {
      this.fail("Written here, but Yukti could not count it", e);
    }
  }

  async log(i: LogInput): Promise<void> {
    const { at, until, kind, target } = i;
    const text = oneLine(i.text);
    const note = i.saveTo === "daily" ? null : this.logNote(target);
    const toDaily = i.saveTo !== "task" || !note;
    const range = until ? `-${clock(until)}` : "";
    const long = until ? duration(minutes(at, until)) : "";
    const linked = target && this.file(target.path) ? [target.path] : [];
    const write = (time: string, task: string): string =>
      kind === "activity" ? this.line({ time: time + range, text, duration: long, ...(until ? { minutes: minutes(at, until) } : {}), task }) : noteLine(this.settings, kind, time, text, task, this.settings.places[kind].tag);
    if (toDaily) {
      const d = await this.daily(at);
      await this.put(d, this.headingFor(kind), write(clock(at), this.links(linked, d.path)));
    }
    if (note) {
      await this.put(note, this.settings.taskHeading, write(stamp(at), ""), this.taskOrder());
      if (until) await addEntry(this.app, this.settings, note, at, until, text);
    }
    if (until) await this.count(target, at, until, text);
    new Notice(`${kind === "activity" ? "Logged" : KIND_INFO[kind].label} ${clock(at)}${range} → ${[toDaily ? "daily note" : "", note?.basename ?? ""].filter((x) => x !== "").join(" + ")}`);
  }

  private dailyRunning(s: Session, from: string): string {
    return this.line({ time: clock(new Date(s.startedAt)), text: s.title, duration: RUNNING, task: this.links(s.visited, from), running: true }) + notes(saidOf(s));
  }

  private taskRunning(s: Session, after = ""): string {
    return this.line({ time: stamp(new Date(s.segmentStartedAt)), text: s.title, duration: RUNNING, running: true }) + (after || notes(saidOf(s)));
  }

  /** Writes the running lines, so the start is on paper even if Obsidian closes. */
  private async open(s: Session): Promise<Session> {
    const note = this.logNote(s.target);
    let next: Session = { ...s, dailyPath: null, dailyLine: null, taskLine: null };
    if (s.logToDaily) {
      const d = await this.daily(new Date(s.startedAt));
      const dailyLine = this.dailyRunning(s, d.path);
      await this.put(d, this.headingFor("activity"), dailyLine);
      next = { ...next, dailyPath: d.path, dailyLine };
    }
    if (note) {
      const taskLine = this.taskRunning(s);
      await this.put(note, this.settings.taskHeading, taskLine, this.taskOrder());
      await addEntry(this.app, this.settings, note, new Date(s.segmentStartedAt), null, s.title);
      next = { ...next, taskLine };
    }
    return next;
  }

  /** Completes the running lines. */
  private async close(s: Session, now: Date, outcome: string): Promise<void> {
    const start = new Date(s.startedAt);
    if (s.logToDaily) {
      const d = this.file(s.dailyPath) ?? (await this.daily(start));
      const time = `${clock(start)}-${clock(now)}`;
      const long = duration(minutes(start, now));
      const done = this.line({ time, text: s.title, duration: long, minutes: minutes(start, now), task: this.links(s.visited, d.path) }) + notes(saidOf(s), outcome);
      await this.app.vault.process(d, (t) => finishLine(t, { heading: this.headingFor("activity"), running: s.dailyLine, done, start: clock(start), time, duration: long, order: "oldest" }));
    }
    await this.closeTask(s, now, notes(saidOf(s), outcome));
  }

  private async closeTask(s: Session, now: Date, after: string): Promise<void> {
    const start = new Date(s.segmentStartedAt);
    const note = this.logNote(s.target);
    if (note) {
      const time = `${stamp(start)}-${clock(now)}`;
      const long = duration(minutes(start, now));
      const done = this.line({ time, text: s.title, duration: long, minutes: minutes(start, now) }) + after;
      await this.app.vault.process(note, (t) => finishLine(t, { heading: this.settings.taskHeading, running: s.taskLine, done, start: stamp(start), time, duration: long, order: this.taskOrder() }));
      await closeEntry(this.app, this.settings, note, start, now);
    }
    await this.count(s.target, start, now, s.title);
  }

  // ---------- the timer ----------

  private static remindAt(from: number, after: number): string | null {
    return after > 0 ? new Date(from + after * 60_000).toISOString() : null;
  }

  async start(i: StartInput): Promise<void> {
    if (i.endsAt && i.endsAt.getTime() <= Date.now()) {
      await this.log({ kind: "activity", text: saidOf(i) ? `${i.title}: ${saidOf(i)}` : i.title, at: i.startedAt, until: i.endsAt, target: i.target, saveTo: i.saveTo });
      return;
    }
    if (!(await this.oneClock.clear(i.title))) throw new Error("the other timer is still running.");
    const note = i.saveTo === "daily" ? null : this.logNote(i.target);
    // "Daily note" means no log in the task's note; the line still links to it.
    const target = i.target && !note ? { ...i.target, own: false } : i.target;
    const at = i.startedAt.toISOString();
    const session = await this.open({
      title: i.title, why: i.why, details: i.details, startedAt: at, segmentStartedAt: at, target,
      logToDaily: i.saveTo !== "task" || !note, visited: i.target && this.file(i.target.path) ? [i.target.path] : [],
      dailyPath: null, dailyLine: null, taskLine: null, banked: 0, pausedAt: null, remind: i.remind, remindAt: i.endsAt?.toISOString() ?? DayLoggerPlugin.remindAt(Date.now(), i.remind),
    });
    await this.setSession(session);
    new Notice(`▶ ${i.title}`);
  }

  /** Saves the time so far. The clock stands still until you resume. */
  async pause(): Promise<void> {
    const s = this.session;
    if (!s || s.pausedAt !== null) return;
    const now = new Date();
    await this.close(s, now, "");
    await this.setSession({ ...s, banked: s.banked + minutes(new Date(s.startedAt), now), pausedAt: now.toISOString(), dailyPath: null, dailyLine: null, taskLine: null });
    new Notice(`Paused: ${s.title}`);
  }

  async resume(): Promise<void> {
    const s = this.session;
    if (!s || s.pausedAt === null || !(await this.oneClock.clear(s.title))) return;
    const now = new Date();
    const left = s.remindAt === null ? null : Math.max(60_000, Date.parse(s.remindAt) - Date.parse(s.pausedAt));
    await this.setSession(await this.open({
      ...s, startedAt: now.toISOString(), segmentStartedAt: now.toISOString(), pausedAt: null, visited: s.target && this.file(s.target.path) ? [s.target.path] : [],
      remindAt: left === null ? null : new Date(now.getTime() + left).toISOString(),
    }));
  }

  async stop(start?: Date, end: Date = new Date(), outcome = ""): Promise<void> {
    const s = this.session;
    if (!s) return;
    let mins = 0;
    if (s.pausedAt === null) {
      const fixed = this.withStart(s, start);
      await this.close(fixed, end, outcome);
      mins = minutes(new Date(fixed.startedAt), end);
    }
    await this.setSession(null);
    new Notice(`⏹ ${s.title}: ${duration(s.banked + mins)}`);
    this.oneClock.offer(() => this.session === null);
  }

  /** A corrected start also moves the task's line, unless you changed the task midway: then that part began later. */
  private withStart(s: Session, start: Date | undefined): Session {
    if (!start) return s;
    const at = start.toISOString();
    return { ...s, startedAt: at, segmentStartedAt: s.segmentStartedAt === s.startedAt || Date.parse(s.segmentStartedAt) < start.getTime() ? at : s.segmentStartedAt };
  }

  private async correct(to: { title: string; startedAt: Date; remind: number }): Promise<void> {
    const s = this.session;
    if (!s) return;
    const next = { ...this.withStart(s, to.startedAt), title: to.title, remind: to.remind, remindAt: to.remind === s.remind ? s.remindAt : DayLoggerPlugin.remindAt(Date.now(), to.remind) };
    const swap = async (file: TFile | null, heading: string, old: string | null, line: string, start: string, order: LogOrder): Promise<void> => {
      if (file && old !== null && old !== line) await this.app.vault.process(file, (t) => finishLine(t, { heading, running: old, done: line, start, time: start, duration: RUNNING, order, still: true }));
    };
    const d = this.file(s.dailyPath);
    if (s.logToDaily && d) {
      next.dailyLine = this.dailyRunning(next, d.path);
      await swap(d, this.headingFor("activity"), s.dailyLine, next.dailyLine, clock(to.startedAt), "oldest");
    }
    const note = this.logNote(s.target);
    if (note) {
      next.taskLine = this.taskRunning(next);
      await swap(note, this.settings.taskHeading, s.taskLine, next.taskLine, stamp(new Date(next.segmentStartedAt)), this.taskOrder());
    }
    await this.setSession(next);
  }

  /** The old task's part ends here; the same timer goes on in the new one. */
  private async switchTask(t: Target): Promise<void> {
    const s = this.session;
    if (!s || s.pausedAt !== null) return;
    if (s.target?.path === t.path && s.target.title === t.title) {
      new Notice(`Already on ${t.title}.`);
      return;
    }
    const now = new Date();
    const to = this.file(t.path);
    const before = this.logNote(s.target);
    await this.closeTask(s, now, before && to ? ` (switched to ${this.app.fileManager.generateMarkdownLink(to, before.path)})` : "");
    const next: Session = { ...s, target: t, segmentStartedAt: now.toISOString(), visited: s.visited.includes(t.path) ? s.visited : [...s.visited, t.path], taskLine: null };
    const note = this.logNote(t);
    if (note) {
      next.taskLine = this.taskRunning(next, " (continued)");
      await this.put(note, this.settings.taskHeading, next.taskLine, this.taskOrder());
      await addEntry(this.app, this.settings, note, now, null, s.title);
    }
    if (s.logToDaily) {
      const d = this.file(s.dailyPath) ?? (await this.daily(new Date(s.startedAt)));
      const line = this.dailyRunning(next, d.path);
      const from = clock(new Date(s.startedAt));
      await this.app.vault.process(d, (x) => finishLine(x, { heading: this.headingFor("activity"), running: s.dailyLine, done: line, start: from, time: from, duration: RUNNING, order: "oldest", still: true }));
      next.dailyPath = d.path;
      next.dailyLine = line;
    }
    await this.setSession(next);
    if (t.own) await this.change({ lastTaskPath: t.path });
    new Notice(`Now on ${t.title}`);
  }

  // ---------- on screen ----------

  private tick(): void {
    const s = this.session;
    if (!s) return;
    this.paint();
    if (this.asking || s.pausedAt !== null || s.remindAt === null || Date.now() < Date.parse(s.remindAt)) return;
    this.asking = true;
    if (Platform.isMobile && typeof navigator.vibrate === "function") navigator.vibrate([200, 100, 200]);
    // No name in it: notifications show on shared and locked screens.
    if (!Platform.isMobile && typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("Day Logger", { body: "Still doing this?" });
    const asked = Date.parse(s.remindAt);
    new RemindModal(this.app, s, (still) => {
      this.asking = false;
      const now = this.session;
      if (!now) return;
      void this.setSession({ ...now, remindAt: DayLoggerPlugin.remindAt(Date.now(), now.remind) });
      if (!still) this.openStop(Date.now() - asked > LATE_MS ? asked : null);
    }).open();
  }

  private elapsed(s: Session): string {
    return ticking(s.banked * 60_000 + (s.pausedAt === null ? Date.now() - Date.parse(s.startedAt) : 0));
  }

  private paint(): void {
    const s = this.session;
    const paused = s !== null && s.pausedAt !== null;
    const label = s ? `Stop the timer: ${s.title}` : "Start the timer";
    if (this.ribbon.getAttribute("aria-label") !== label) {
      setIcon(this.ribbon, s ? "square" : "play");
      setTooltip(this.ribbon, label);
      this.ribbon.setAttr("aria-label", label);
      this.ribbon.toggleClass("dl-ribbon-on", s !== null);
    }
    this.paintHeader();

    const key = s ? `${s.title}${String(paused)}` : "idle";
    if (this.status.dataset["key"] !== key) {
      this.status.dataset["key"] = key;
      this.status.empty();
      setIcon(this.status.createSpan({ cls: "dl-status-icon", attr: { "aria-hidden": "true" } }), s ? (paused ? "pause" : "play") : "notebook-pen");
      this.status.createSpan({ cls: "dl-status-text", text: s ? s.title : "Log" });
      if (s) this.status.createSpan({ cls: "dl-status-clock" });
      this.status.toggleClass("is-running", s !== null && !paused);
      this.status.toggleClass("is-paused", paused);
      this.status.setAttr("aria-label", s ? `${paused ? "Paused" : "Timer on"}: ${s.title}. Pause, stop or log` : "Start the timer, or log something");
    }
    if (s) this.status.querySelector(".dl-status-clock")?.setText(this.elapsed(s));
    this.paintBanner(s);
  }

  private paintBanner(s: Session | null): void {
    const want: BannerPlace = Platform.isPhone ? this.settings.bannerPhone : this.settings.bannerComputer;
    const other = s ? (yukti(this.app)?.running() ?? null) : null;
    // Paused beside Yukti's timer: that one matters now. Both running: one strip each.
    const place: BannerPlace = s === null || (other && s.pausedAt !== null) ? "off" : other && !other.paused && (Platform.isPhone ? want !== "off" : want === "bottom") ? (want === "top" ? "bottom" : "top") : want;
    if (s === null || place === "off") {
      this.banner.render(null, "off");
      return;
    }
    const paused = s.pausedAt !== null;
    this.banner.render({
      id: s.title,
      note: s.why,
      icon: paused ? "pause" : "play",
      context: s.target && s.target.title !== s.title ? s.target.title : "",
      main: s.title,
      clock: this.elapsed(s),
      times: s.pausedAt !== null ? `paused at ${clockOf(Date.parse(s.pausedAt))}` : `since ${clockOf(Date.parse(s.startedAt))}${s.remindAt ? ` · reminder ${clockOf(Date.parse(s.remindAt))}` : ""}`,
      paused,
      onOpen: () => void this.openNote(s),
      onTimes: () => this.openCorrect(),
      actions: [
        { key: "pause", label: paused ? "Resume" : "Pause", icon: paused ? "play" : "pause", run: () => this.togglePause() },
        { key: "log", label: "Log", icon: "notebook-pen", run: () => this.openLog("thought") },
        { key: "stop", label: "Stop", icon: "square", run: () => this.openStop() },
      ],
    }, place);
  }

  /** The task's note, or else the daily note the line is in. */
  private async openNote(s: Session): Promise<void> {
    const file = this.file(s.target?.path ?? null) ?? this.file(s.dailyPath) ?? (await this.daily(new Date()));
    await this.app.workspace.getLeaf("tab").openFile(file);
  }

  private headerEntries(): HeaderEntry[] {
    return [
      { title: "Log what I did", icon: "notebook-pen", run: () => this.openLog("activity") },
      this.session ? { title: "Stop the day timer", icon: "square", run: () => this.openStop() } : { title: "Start the day timer", icon: "play", run: () => this.toggle() },
    ];
  }

  /** Phones hide the ribbon, so one button in the top bar opens a menu. With Yukti, that one's menu holds these too. */
  private syncHeader(): void {
    if (yukti(this.app)?.ownsHeader) {
      this.clearHeader();
      return;
    }
    const open = new Set<ItemView>();
    this.app.workspace.iterateRootLeaves((leaf) => {
      const { view } = leaf;
      if (!(view instanceof ItemView)) return;
      open.add(view);
      if (this.header.has(view)) return;
      const b = view.addAction("notebook-pen", "Day Logger menu", () => {
        const menu = new Menu();
        for (const e of this.headerEntries()) menu.addItem((i) => i.setTitle(e.title).setIcon(e.icon).onClick(e.run));
        const at = b.getBoundingClientRect();
        menu.showAtPosition({ x: at.left, y: at.bottom + 4 });
      });
      this.header.set(view, b);
    });
    for (const view of [...this.header.keys()]) if (!open.has(view)) this.header.delete(view);
    this.paintHeader();
  }

  private clearHeader(): void {
    this.header.forEach((b) => b.remove());
    this.header.clear();
  }

  private paintHeader(): void {
    this.header.forEach((b) => b.toggleClass("is-active", this.session !== null));
  }

  /** Opens that day's note, made from the template if needed. Your daily template's ← and → links call this. */
  async openDaily(day: Date | string | number, newTab = false): Promise<void> {
    const file = await this.daily(day instanceof Date ? day : new Date(day));
    await this.app.workspace.getLeaf(newTab).openFile(file);
  }
}
