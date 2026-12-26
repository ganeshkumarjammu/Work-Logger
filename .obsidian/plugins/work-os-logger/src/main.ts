import {
  AbstractInputSuggest, App, FuzzySuggestModal, Modal, Modifier, Notice, Platform, Plugin, PluginSettingTab, Setting, TFile, TFolder,
  moment, normalizePath,
} from "obsidian";
import {
  Back, Days, INTERRUPTIONS, KINDS, Timer, kindOf, buildNow, buildStatus, buildWeekBlock, emptyDay, fmtDur, hhmm, inboxItems,
  insertUnderHeading, isoWeekLabel, level, parseDaily, parseNow, parsePaused, removeExactLine, replaceAutoBlock, safeName, fileSlug,
  scoreData, streak, stripStamp, sumTimeLog, parseCheckboxes, setCheckbox, plainText, dueOf, totalAll, weekStart, ymd,
  Pin, parsePin, PRIORITIES, PriorityId, parsePriority, priorityOfText, priorityRank, stripTaskMarks, DateFilter, matchesDate,
  parseDateInput, nextWeekday, addDays, OUTCOMES, countOutcomes, asHeading, DEFAULT_LOG_HEADING, leadingTime,
  RUN_MARK, upsertRunningLine, removeRunningLines,
} from "./core";
import { CHECK_IN_CHOICES, FocusCheckModal, IntentionModal, clock, focusMessage, tallyFocus, type FocusAnswer, type FocusTally } from "./focus";

import { blossom, cheer, type Cheer } from "../../../../.plugin-source/shared/bloom";

/** How the running-line sync treats a timer change. "keep" leaves the notes alone (the caller writes them). */
type LineSync = "sync" | "keep";

/** Fired on the workspace whenever the timer starts, stops or changes, so other plugins (Task Hub) can redraw. */
export const TIMER_EVENT = "work-os:timer";

/** "what · 🎯 intention" for a time-log line. Written after " — " in the daily note so the task name stays first. */
const withIntent = (what: string, intent?: string): string => [what, intent ? `🎯 ${intent}` : ""].filter(Boolean).join(" · ");

/** File names are written with _; the card shows them as words. */
const asWords = (name: string): string => name.replace(/_/g, " ");

const timerKey = (t: Timer): string => [t.path, t.start, t.kind, t.activity ?? "", t.label ?? "", t.target ?? 0, t.intent ?? ""].join("|");
import {
  AddTaskState, AddTaskValues, JotState, JotValues, MenuItem, SessionState, SessionValues, TaskGroup, TaskRow,
  renderActivity, renderAddTask, renderJot, renderMenu, renderScore, renderSession, renderTaskList,
} from "./ui";

/** Folders are settings, so the add-on works in any vault. Defaults match the Work OS vault. */
interface Folders {
  daily: string;
  weekly: string;
  tasks: string;
  projects: string;
  templates: string;
  inbox: string;
  meetings: string;
  archive: string;
  /** Where Home, Now (the running timer) and File History live. */
  system: string;
}

const DEFAULT_FOLDERS: Folders = {
  daily: "02_Journal/Daily",
  weekly: "02_Journal/Weekly",
  tasks: "04_Tasks",
  projects: "03_Projects",
  templates: "90_Templates",
  inbox: "01_Inbox",
  meetings: "07_People/Meetings",
  archive: "99_Archive",
  system: "00_Home",
};

/** Every path the add-on uses. Rebuilt from the settings by applyFolders(); never written to anywhere else. */
const F = {
  home: "",
  inboxFolder: "",
  inbox: "",
  archive: "",
  now: "",
  daily: "",
  tasksFile: "",
  looseTasks: "",
  projects: "",
  projectsIndex: "",
  allTasks: "",
  history: "",
  weekly: "",
  meetings: "",
  templates: "",
};

/** "  /02 Tasks/ " -> "02 Tasks"; "" or "/" -> "" (the vault root). */
function cleanFolder(s: string): string {
  const p = normalizePath(s.trim());
  return p === "/" ? "" : p.replace(/^\/+|\/+$/g, "");
}

/** "folder/", or nothing for the vault root. */
function pre(folder: string): string {
  return folder ? `${folder}/` : "";
}

function inFolder(folder: string, name: string): string {
  return folder ? `${folder}/${name}` : name;
}

function applyFolders(f: Folders): void {
  Object.assign(F, {
    home: inFolder(f.system, "Home.md"),
    now: inFolder(f.system, "Now.md"),
    history: inFolder(f.system, "File_History.md"),
    inboxFolder: f.inbox,
    inbox: inFolder(f.inbox, "Inbox.md"),
    archive: f.archive,
    daily: f.daily,
    weekly: f.weekly,
    tasksFile: inFolder(f.tasks, "Tasks.md"),
    looseTasks: f.tasks,
    allTasks: inFolder(f.tasks, "All_Tasks.md"),
    projects: f.projects,
    projectsIndex: inFolder(f.projects, "Projects_Index.md"),
    meetings: f.meetings,
    templates: f.templates,
  });
}

/** Notes the add-on needs; made by "Set up this vault", or the first time they are opened. */
const STARTER: Record<"home" | "allTasks" | "tasksFile", string> = {
  home: "# Home\n\n```work-os\n```\n\n## All tasks\n```work-os-tasks\n```\n",
  allTasks: "# All Tasks\n\n```work-os-tasks\n```\n",
  tasksFile: "---\ntype: tasks\n---\n# Tasks\n\n## Now (max 3)\n- [ ] \n\n## Next (this week)\n- [ ] \n\n## Waiting on someone\n- [ ] \n\n## Later / Someday\n- [ ] \n",
};
const TIME_LOG = "## Time Log";
/** Where journal notes lived in earlier versions; still read, and moved on request. */
const LEGACY_DAILY = "01 Daily";
const LEGACY_REVIEWS = ["04 Reviews/Weekly", "04 Reviews/Monthly", "04 Reviews/Quarterly", "04 Reviews/Yearly"];
const DATE_NAME = /^\d{4}-\d\d-\d\d$/;
const INBOX_ITEMS = "## Items";
const OTHER = "Other (type a name)";
const NONE = "No project";
const TO_INBOX = "Inbox (decide later)";
const SAMPLE_MARK = "(sample)";
const GATHER = "## 2 Gather";
/** Time-stamped one-liners written while working; they never change the timer or the logged minutes. */
const JOTS = "## Notes as I go";

/** "call, #idea  follow-up" -> "#call #idea #follow-up". Letters, digits, _ - / only, as Obsidian tags allow. */
function tagList(raw: string): string {
  const seen = new Set<string>();
  for (const part of raw.split(/[\s,]+/)) {
    const t = part.replace(/^#+/, "").replace(/[^\p{L}\p{N}_\-/]/gu, "");
    if (t && !/^\d+$/.test(t)) seen.add(`#${t}`); // a tag that is only digits is not a tag in Obsidian
  }
  return Array.from(seen).join(" ");
}

/** The names people see. Command ids stay the same, so existing hotkeys keep working. */
const TASK_TIMER = "Task Timer";
const QUICK_LOG = "Quick Log";
const MENU_NAME = "Work OS Menu";
/** Marks a Quick Log line in the Time Log. It has no [mins::], so it is never counted as time. */
const QUICK_MARK = "📝";

/** Where Quick Log (Ctrl+Shift+J) lines go: under the time-log heading (one timeline) or the notes heading. */
type QuickUnder = "log" | "notes";

/** Where time and jots are written. The scoreboard counts only what is in the daily notes. */
type LogTo = "both" | "task" | "daily";
const LOG_TO: { id: LogTo; label: string }[] = [
  { id: "both", label: "Both: task note and daily note" },
  { id: "task", label: "Task note only (not counted on the scoreboard)" },
  { id: "daily", label: "Daily note only (task note's total not updated)" },
];

interface Settings {
  dailyGoalMins: number;
  capMins: number;
  skipWeekends: boolean;
  meetingSeries: string[];
  logTo: LogTo;
  /** The focus length picked last time on the Start screen (0 = no limit). */
  focusMins: number;
  folders: Folders;
  /** Daily note name, as a date format: YYYY-MM-DD, DD-MM-YYYY, YYYY/MM/YYYY-MM-DD (subfolders) … */
  dailyFormat: string;
  /** Heading the time log is written under, in task and daily notes (e.g. ## Time Log, ### ⏱ Log). */
  logHeading: string;
  /** Heading the time-stamped notes (Write what I did) go under. */
  notesHeading: string;
  /** New lines at the top of the section (newest first) instead of the bottom. */
  newestFirst: boolean;
  /** The note New task adds to ("" = the Tasks list). Remembered until changed. */
  addTo: string;
  /** New task also makes a task note with the 7 steps. Remembered. */
  makeTaskNote: boolean;
  /** Ctrl+Shift+J: the note picked last time ("" = none, null = never picked yet). */
  jotTask: string | null;
  /** Ctrl+Shift+J: where the line goes when a note is picked. Remembered. */
  jotWriteTo: LogTo;
  /** Ctrl+Shift+J: which heading the line goes under. Default: the time log, so the day reads as one timeline. */
  quickUnder: QuickUnder;
  /** Template for new daily notes ("" = "Daily" in the templates folder). */
  dailyTemplate: string;
  /** "Still focused?" every this many minutes while timing (0 = off). */
  checkInMins: number;
  /** Shows the "Working on" banner while a timer runs. */
  focusBanner: boolean;
  /** A flower when a task is finished or time is saved. */
  celebrate: boolean;
}

interface LastLog {
  date: string;
  mins: number;
  title: string;
  taskPath: string | null;
  taskLine: string;
  dailyPath: string;
  dailyLine: string;
}

/** Only device-level things are kept here. Everything that matters lives in notes, so it syncs with the vault. */
interface Store {
  settings: Settings;
  lastLog: LastLog | null;
  /** Focus check-ins: today's count, the run and the best run. */
  focus: FocusTally | null;
}

interface TaskOpts {
  start?: boolean;
  open?: boolean;
  asked?: string;
  ask?: boolean;
  /** The task that is paused for this one; stopping this one offers to go back to it. */
  back?: Back | null;
}

/** What interrupted you. Written at the start of the interruption's label, so the Time Log shows it. */
const INTERRUPT_TYPES = ["📞 A call", "💬 A message", "🤝 A person", "⚡ Something else"] as const;

/** What "go back to" should point at when this timer is set aside. */
function backOf(r: Timer): Back | null {
  if (r.activity === "interrupt") return r.back ?? null;
  return { path: r.path, title: r.title, activity: r.activity ?? "work", label: r.label ?? "", intent: r.intent ?? "" };
}

const DEFAULTS: Settings = {
  dailyGoalMins: 240,
  capMins: 180,
  skipWeekends: true,
  meetingSeries: ["Weekly Team Meeting", "1-1"],
  logTo: "both",
  focusMins: 25,
  folders: { ...DEFAULT_FOLDERS },
  dailyFormat: "YYYY-MM-DD",
  dailyTemplate: "",
  logHeading: TIME_LOG,
  notesHeading: JOTS,
  newestFirst: false,
  addTo: "",
  makeTaskNote: true,
  jotTask: null,
  jotWriteTo: "both",
  quickUnder: "log",
  checkInMins: 15,
  focusBanner: true,
  celebrate: true,
};

const FALLBACK: Record<string, string> = {
  Inbox: `# Inbox\n\n${INBOX_ITEMS}\n`,
  Daily: `---\ntype: daily\ndate: {{date}}\n---\n# {{date}}\n\n## One Thing (today is a success if...)\n- \n\n${TIME_LOG}\n\n${JOTS}\n\n## Status update\n%% status:start %%\n%% status:end %%\n\n## Shutdown\n- [ ] What pulled me away today? → \n- [ ] Tomorrow's One Thing chosen\n`,
  "Task Note": `---\ntype: task\nstatus: todo\nproject: "{{project}}"\ncreated: {{date}}\nactual_mins: 0\n---\n# {{title}}\n\n**Asked:** {{asked}}\n\n${TIME_LOG}\n`,
  Meeting: `---\ntype: meeting\ndate: {{date}}\nseries: "{{series}}"\n---\n# {{title}}\n\nPrevious: {{previous}}\n\n## Open actions from last time\n{{carryover}}\n\n## Notes\n- \n\n## Actions\n- [ ] \n\n${TIME_LOG}\n`,
  Project: `---\ntype: project\nstatus: active\nstart: {{date}}\n---\n# {{title}}\n\n## Tasks\n\n${TIME_LOG}\n`,
  "Project Info": `# {{title}}: Info & Messages\n\n## Log\n`,
  "Project Learning": `# {{title}}: Learning Notes\n`,
  "Project Explain": `# {{title}}: Explain It\n`,
  "Weekly Review": `# Week of {{date}}\n\n%% week:start %%\n%% week:end %%\n`,
};

/** The notes every project gets: <Project>_<suffix>.md, made from the "Project <suffix>" template. */
const PROJECT_PARTS = ["Info", "Learning", "Explain"] as const;
/** Template names used before file names had no spaces; still found in older vaults. */
const LEGACY_TEMPLATE: Record<string, string> = {
  "Project Info": "Project Info & Messages",
  "Project Learning": "Project Learning Notes",
  "Project Explain": "Project Explain It",
};

/** Under 15 seconds counts as nothing; anything longer counts as at least 1 minute. */
function toMins(ms: number): number {
  return ms < 15000 ? 0 : Math.max(1, Math.round(ms / 60000));
}

/** Fills {{name}} and {{name:FORMAT}} placeholders (the second form is what Periodic Notes uses, e.g. {{monday:YYYY-MM-DD}}). */
function fill(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{(\w+(?::[^}]*)?)\}\}/g, (m, k: string) => (k in vars ? vars[k] : m));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function oneLine(s: string): string {
  return s.split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join(" / ");
}

class PromptModal extends Modal {
  private done = false;
  /** With `optional`, an empty answer is accepted and Esc submits "" too, so the flow always continues. */
  constructor(app: App, private heading: string, private onSubmit: (value: string) => void, private optional = false) {
    super(app);
  }
  onOpen(): void {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: this.heading });
    const input = contentEl.createEl("input", { type: "text" });
    input.style.width = "100%";
    input.setAttribute("aria-label", this.heading);
    const submit = () => {
      const v = input.value.trim();
      if ((!v && !this.optional) || this.done) return;
      this.done = true;
      this.close();
      this.onSubmit(v);
    };
    input.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        submit();
      }
    });
    const btn = contentEl.createEl("button", { text: this.optional ? "OK (or skip)" : "OK", cls: "mod-cta" });
    btn.style.marginTop = "12px";
    btn.addEventListener("click", submit);
    window.setTimeout(() => input.focus(), 0);
  }
  onClose(): void {
    this.contentEl.empty();
    if (this.optional && !this.done) {
      this.done = true;
      this.onSubmit("");
    }
  }
}

class PickModal<T> extends FuzzySuggestModal<T> {
  constructor(app: App, private items: T[], private label: (item: T) => string, placeholder: string, private onPick: (item: T) => void) {
    super(app);
    this.setPlaceholder(placeholder);
  }
  getItems(): T[] {
    return this.items;
  }
  getItemText(item: T): string {
    return this.label(item);
  }
  onChooseItem(item: T): void {
    this.onPick(item);
  }
}

const PICKABLE = KINDS.filter((k) => k.id !== "interrupt");

/** "What are you doing now?" — tap a kind (no typing needed); a few words are optional. Esc keeps the default. */
class ActivityModal extends Modal {
  private picked = false;
  constructor(app: App, private heading: string, private onPick: (activity: string, label: string) => void, private onSkip: () => void) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(this.heading);
    const input = renderActivity(this.contentEl, PICKABLE.map((k) => ({ emoji: k.emoji, label: k.label })), "What exactly? (optional, e.g. read the error logs)", (i, text) => {
      if (this.picked) return;
      this.picked = true;
      this.close();
      this.onPick(PICKABLE[i].id, text);
    });
    window.setTimeout(() => input.focus(), 0);
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.picked) {
      this.picked = true;
      this.onSkip();
    }
  }
}

class ForgotModal extends Modal {
  constructor(app: App, private title: string, private mins: number, private onPick: (mins: number | null) => void) {
    super(app);
  }
  onOpen(): void {
    const { contentEl } = this;
    contentEl.createEl("h3", { text: `Timer ran ${fmtDur(this.mins)}` });
    contentEl.createEl("p", { text: `On "${this.title}". Was it left running? Pick what to log.` });
    const options: [string, number | null][] = [
      [`Log all ${fmtDur(this.mins)}`, this.mins],
      ["Log 2h", 120], ["Log 1h", 60], ["Log 30m", 30],
      ["Log nothing", null],
    ];
    for (const [label, value] of options) {
      const b = contentEl.createEl("button", { text: label });
      b.style.margin = "4px";
      b.addEventListener("click", () => {
        this.close();
        this.onPick(value);
      });
    }
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** The one Session screen: start, log a finished piece of work, or edit and stop the running timer. */
/** Type-ahead for the Task box: any note in the vault. */
class TaskSuggest extends AbstractInputSuggest<TFile> {
  constructor(app: App, input: HTMLInputElement, private find: (q: string) => TFile[], private onPick: (path: string, label: string) => void) {
    super(app, input);
  }
  protected getSuggestions(query: string): TFile[] {
    return this.find(query);
  }
  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.createDiv({ text: file.basename });
    const folder = file.parent && !file.parent.isRoot() ? file.parent.path : "";
    if (folder) el.createEl("small", { text: folder, cls: "wos-suggest-folder" });
  }
  selectSuggestion(file: TFile): void {
    this.onPick(file.path, file.basename);
    this.close();
  }
}

/** Ctrl+Shift+J: what happened, which note, where to write. */
class JotModal extends Modal {
  constructor(app: App, private state: JotState, private onDone: (v: JotValues) => void, private find: (q: string) => TFile[]) {
    super(app);
  }
  onOpen(): void {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText(`✏️ ${QUICK_LOG}`);
    const input = renderJot(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      (el, onPick) => new TaskSuggest(this.app, el, this.find, onPick),
    );
    if (!Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** New task: name, "Add to" (any note), task note or not. */
class AddTaskModal extends Modal {
  constructor(app: App, private state: AddTaskState, private onDone: (v: AddTaskValues) => void, private find: (q: string) => TFile[]) {
    super(app);
  }
  onOpen(): void {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText("New task");
    const input = renderAddTask(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      (el, onPick) => new TaskSuggest(this.app, el, this.find, onPick),
    );
    if (!Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

class SessionModal extends Modal {
  constructor(
    app: App,
    private state: SessionState,
    private onDone: (v: SessionValues) => void,
    private onMore?: () => void,
    private find?: (q: string) => TFile[],
  ) {
    super(app);
  }
  onOpen(): void {
    this.modalEl.addClass("wos-session-modal");
    this.titleEl.setText(this.state.running ? `⏱ ${TASK_TIMER}: timing now` : `⏱ ${TASK_TIMER}`);
    const input = renderSession(
      this.contentEl,
      this.state,
      (v) => {
        this.close();
        this.onDone(v);
      },
      this.onMore
        ? () => {
          this.close();
          this.onMore?.();
        }
        : undefined,
      (input, onPick) => {
        const find = this.find;
        if (find) new TaskSuggest(this.app, input, find, onPick);
      },
    );
    // on a phone the keyboard would cover half the screen at once, so only focus on desktop
    if (!Platform.isMobile) window.setTimeout(() => input.focus(), 0);
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

/** At Stop: did you do what you said? One tap. Esc saves without a mark. */
class OutcomeModal extends Modal {
  private picked = false;
  constructor(app: App, private promise: string, private onPick: (mark: string) => void) {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText("Did you do it?");
    const { contentEl } = this;
    contentEl.addClass("wos-quick");
    contentEl.createEl("div", { cls: "wos-q-running", text: `You said: ${this.promise}` });
    const row = contentEl.createDiv({ cls: "wos-q-buttons" });
    OUTCOMES.forEach((o, i) => {
      const b = row.createEl("button", { text: o.label, cls: i === 0 ? "mod-cta wos-q-main" : "wos-q-main" });
      b.addEventListener("click", () => this.pick(o.mark));
      if (i === 0) window.setTimeout(() => b.focus(), 0);
    });
    contentEl.createEl("div", { cls: "wos-q-label", text: "Be honest: it is only for you. Esc saves without a mark." });
  }
  private pick(mark: string): void {
    if (this.picked) return;
    this.picked = true;
    this.close();
    this.onPick(mark);
  }
  onClose(): void {
    this.contentEl.empty();
    if (!this.picked) {
      this.picked = true;
      this.onPick("");
    }
  }
}

/** One menu for everything: a single hotkey (or one tap on the phone), then a letter. */
class MenuModal extends Modal {
  constructor(app: App, private status: string, private items: MenuItem[], private version = "") {
    super(app);
  }
  onOpen(): void {
    this.titleEl.setText(MENU_NAME);
    const pick = (item: MenuItem) => {
      this.close();
      item.run();
    };
    renderMenu(this.contentEl, this.status, this.items, pick, this.version);
    for (const item of this.items) {
      this.scope.register([], item.key, () => {
        pick(item);
        return false;
      });
    }
  }
  onClose(): void {
    this.contentEl.empty();
  }
}

export default class WorkOSLogger extends Plugin {
  store: Store = { settings: { ...DEFAULTS }, lastLog: null, focus: null };
  /** When the next focus check-in is due, for the timer that started at `start`. */
  private nextCheck: { start: number; at: number } | null = null;
  private checkOpen = false;
  private bannerEl: HTMLElement | null = null;
  /** The banner was closed for this timer (by its start time); it comes back with the next timer. */
  private bannerHiddenFor: number | null = null;
  running: Timer | null = null;
  /** A task set aside with Pause; Menu → C picks it up again. */
  paused: Timer | null = null;
  /** The pinned task (Menu → G): start, jot and "log forgotten" use it until it is cleared. */
  pin: Pin | null = null;
  private filters = new WeakMap<HTMLElement, DateFilter>();
  /** Start time of the session whose focus goal was already celebrated, so the 🎯 message shows once. */
  private goalShown: number | null = null;
  inboxCount = 0;
  todayTotal = 0;
  private statusEl: HTMLElement | null = null;
  private dayCache = new Map<string, ReturnType<typeof emptyDay>>();
  private boards = new Set<HTMLElement>();
  private taskLists = new Set<HTMLElement>();
  private showAll = new WeakMap<HTMLElement, boolean>();
  private listTimer: number | null = null;
  private refreshTimer: number | null = null;

  /**
   * For other plugins in this vault (Task Hub). Local calls only: nothing here talks to the network.
   * Everything still goes through the normal timer, so the notes stay the record.
   */
  readonly api = {
    version: 1,
    /** What is being timed now, or null. */
    current: (): { path: string; title: string; label: string; start: number; intent: string } | null => {
      const r = this.running;
      return r ? { path: r.path, title: r.title, label: r.label ?? "", start: r.start, intent: r.intent ?? "" } : null;
    },
    /** Times a task note; with path null, times today's note with the label (a checkbox task has no note of its own). */
    start: async (path: string | null, label: string): Promise<void> => {
      await this.loadRunning();
      const task = path ? this.file(path) : null;
      if (path && !task) {
        new Notice("That task note is gone.");
        return;
      }
      const file = task ?? (await this.ensureDaily(this.today()));
      await this.startTimer(file, "work", { label });
    },
    /** Stops the timer, the same as Menu → S. */
    stop: async (): Promise<void> => {
      await this.loadRunning();
      await this.requestStop(false);
    },
    /** Finishes a task note, the same as Menu → D (stops its timer, ticks its boxes, counts it for the week). Without the flower: the plugin that asked shows its own. */
    finish: async (path: string): Promise<boolean> => {
      const f = this.file(path);
      if (!f || this.fm(f).type !== "task") return false;
      await this.finishTaskFile(f, null, false);
      return true;
    },
    /** Makes a task note from the Task Note template, the same as Menu → T, without opening it or starting a timer. */
    createTask: async (name: string, project: string | null): Promise<string | null> => {
      if (!safeName(name)) return null;
      const file = await this.createTask(name, project, { start: false, open: false });
      return file.path;
    },
    /** Makes a project with all its parts, the same as Menu → N, without opening it. Returns the project's folder name. */
    createProject: async (name: string): Promise<string | null> => this.createProject(name, { open: false }),
  };

  async onload(): Promise<void> {
    const saved = (await this.loadData()) as Partial<Store> | null;
    if (saved) {
      const s: Partial<Settings> = saved.settings ?? {};
      this.store = {
        settings: { ...DEFAULTS, ...s, folders: { ...DEFAULT_FOLDERS, ...(s.folders ?? {}) } },
        lastLog: saved.lastLog ?? null,
        focus: saved.focus ?? null,
      };
    }
    applyFolders(this.store.settings.folders);

    // Three buttons: ⏱ Task Timer, ✏️ Quick Log, and the full menu.
    this.addRibbonIcon("timer", `${TASK_TIMER}: start, stop or log time on a task (Ctrl+Shift+K)`, () => this.openQuickLog());
    this.addRibbonIcon("pencil", `${QUICK_LOG}: log an action with its time (Ctrl+Shift+J)`, () => this.jot());
    this.addRibbonIcon("layout-grid", `${MENU_NAME}: everything else (Ctrl+Shift+M)`, () => void this.openMenu());
    this.statusEl = this.addStatusBarItem();
    this.statusEl.addEventListener("click", () => this.openQuickLog());
    this.registerInterval(window.setInterval(() => this.renderStatus(), 15000));
    this.registerInterval(window.setInterval(() => this.focusTick(), 1000));
    this.register(() => this.bannerEl?.remove());
    this.addCommand({ id: "focus-check-in-every", name: "Focus: remind me to check in every…", callback: () => this.pickCheckIn() });
    this.addCommand({ id: "focus-check-in-now", name: "Focus: check in now", callback: () => (this.running ? this.askFocus(this.running) : new Notice("No timer is running.")) });

    // Three preset hotkeys. Command ids never change, so keys set in Settings → Hotkeys keep working.
    this.addCommand({
      id: "start-stop-log",
      name: `${TASK_TIMER} (start, stop or log)`,
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "k" }],
      callback: () => this.openQuickLog(),
    });
    this.addCommand({
      id: "open-menu",
      name: `${MENU_NAME} (open)`,
      hotkeys: [{ modifiers: ["Mod", "Shift"], key: "m" }],
      callback: () => void this.openMenu(),
    });
    for (const item of this.menuItems()) {
      // Quick Log gets its own key: Ctrl+Shift+J, type "3:00 ate lunch", Enter
      const hotkeys = item.id === "jot" ? [{ modifiers: ["Mod", "Shift"] as Modifier[], key: "j" }] : undefined;
      this.addCommand({ id: item.id, name: item.id === "jot" ? `${QUICK_LOG} (log an action)` : item.label, hotkeys, callback: () => item.run() });
    }

    this.addCommand({ id: "flatten-daily", name: "Move daily notes into the daily notes folder", callback: () => void this.flattenDailies() });

    this.registerMarkdownCodeBlockProcessor("work-os", (_src, el) => {
      this.boards.add(el);
      void this.paint(el);
    });
    this.registerMarkdownCodeBlockProcessor("work-os-tasks", (_src, el) => {
      this.taskLists.add(el);
      void this.paintTaskList(el);
    });

    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        this.dayCache.delete(oldPath);
        const r = this.running;
        if (r && r.path === oldPath && file instanceof TFile) void this.setRunning({ ...r, path: file.path, title: file.basename });
        const p = this.paused;
        if (p && p.path === oldPath && file instanceof TFile) void this.setRunning(this.running, { ...p, path: file.path, title: file.basename });
        if (this.pin?.path === oldPath && file instanceof TFile) void this.setRunning(this.running, this.paused, { path: file.path, title: file.basename });
        if (oldPath.startsWith(F.inboxFolder + "/") || file.path.startsWith(F.inboxFolder + "/")) void this.refreshInbox().then(() => this.scheduleRefresh());
      }),
    );
    this.registerEvent(
      this.app.metadataCache.on("changed", (file) => {
        if (this.fm(file).type === "task" || this.isDaily(file.path)) this.scheduleSync(file);
        if (this.fm(file).type === "task") this.scheduleRefresh(); // a task was finished or reopened, here or on the other device
      }),
    );
    this.registerEvent(this.app.vault.on("delete", (file) => this.onChanged(file.path)));
    this.registerEvent(this.app.vault.on("create", (file) => this.onChanged(file.path)));
    this.registerEvent(this.app.vault.on("modify", (file) => this.onChanged(file.path)));

    this.addSettingTab(new LoggerSettings(this.app, this));

    this.app.workspace.onLayoutReady(() => {
      // registered only now, so the files Obsidian loads at start-up are not reported as new
      this.registerEvent(this.app.vault.on("create", (file) => {
        if (file instanceof TFile) window.setTimeout(() => void this.onCreated(file), 1500);
      }));
      void (async () => {
        await this.loadRunning();
        await this.refreshInbox();
        await this.refreshAll();
        const r = this.running;
        if (r) new Notice(`▶ Timer still running on "${r.title}" since ${hhmm(new Date(r.start))}`);
        else if (this.paused) new Notice(`⏸ "${this.paused.title}" is paused. Menu → C continues it.`);
        const nested = this.nestedDailies().length;
        if (nested) {
          const n = new Notice(`${nested} journal note${nested === 1 ? " is" : "s are"} still in old folders.\nClick here to move them all into ${F.daily}.`, 0);
          (n as unknown as { noticeEl?: HTMLElement }).noticeEl?.addEventListener("click", () => void this.flattenDailies());
        }
      })();
      window.setTimeout(() => this.checkHotkeys(true), 4000);
    });
  }

  /** Something changed on disk, possibly because sync brought it from the other device. */
  private onChanged(path: string): void {
    if (path.endsWith(".md") && path !== F.now) this.scheduleListRefresh();
    if (path === F.now) void this.loadRunning().then(() => this.renderStatus());
    else if (path.startsWith(F.inboxFolder + "/")) void this.refreshInbox().then(() => this.scheduleRefresh());
    else if (this.isDaily(path)) {
      this.dayCache.delete(path);
      this.scheduleRefresh();
    }
  }

  private syncTimers = new Map<string, number>();

  /** Waits until you stop typing for 2 seconds, so totals are never rewritten mid-edit. */
  private scheduleSync(file: TFile): void {
    const prev = this.syncTimers.get(file.path);
    if (prev !== undefined) window.clearTimeout(prev);
    this.syncTimers.set(file.path, window.setTimeout(() => {
      this.syncTimers.delete(file.path);
      if (this.file(file.path)) void this.syncTotals(file);
    }, 2000));
  }

  private scheduleRefresh(): void {
    if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
    this.refreshTimer = window.setTimeout(() => {
      this.refreshTimer = null;
      void this.refreshAll();
    }, 600);
  }

  private scheduleListRefresh(): void {
    if (this.taskLists.size === 0) return;
    if (this.listTimer !== null) window.clearTimeout(this.listTimer);
    this.listTimer = window.setTimeout(() => {
      this.listTimer = null;
      void this.paintTaskLists();
    }, 700);
  }

  // ---------- all tasks in one place ----------

  async paintTaskLists(): Promise<void> {
    for (const el of Array.from(this.taskLists)) {
      if (!el.isConnected) this.taskLists.delete(el);
      else await this.paintTaskList(el);
    }
  }

  async paintTaskList(el: HTMLElement): Promise<void> {
    try {
      const showAll = this.showAll.get(el) ?? false;
      const filter = this.filters.get(el) ?? { mode: "all" };
      const sections = await this.collectTasks(showAll, filter);
      const foot = el.ownerDocument.createElement("div");
      foot.className = "wos-tasks-foot";
      const b = foot.ownerDocument.createElement("button");
      b.type = "button";
      b.textContent = showAll ? "Hide routine checklists" : "Show routine checklists too";
      b.addEventListener("click", () => {
        this.showAll.set(el, !showAll);
        void this.paintTaskList(el);
      });
      foot.appendChild(b);
      renderTaskList(el, this.today(), sections, foot, {
        current: filter,
        onChange: (f) => {
          this.filters.set(el, f);
          void this.paintTaskList(el);
        },
      });
    } catch (e) {
      console.error("Work OS Logger: task list", e);
      el.textContent = "The task list could not be drawn. See the developer console.";
    }
  }

  /** Open task notes, plus every unticked checkbox in every note. Routine checklists are hidden unless asked for. */
  async collectTasks(showAll: boolean, filter: DateFilter = { mode: "all" }): Promise<{ title: string; empty: string; groups: TaskGroup[] }[]> {
    const today = this.today();
    const keep = (r: TaskRow) => matchesDate(r.due, filter, today);
    /** High priority first, then the earliest date, then by name; rows with neither keep their order. */
    const byPrio = (a: TaskRow, b: TaskRow) =>
      priorityRank(a.priority) - priorityRank(b.priority) || (a.due ?? "9999").localeCompare(b.due ?? "9999");
    const files = this.app.vault
      .getMarkdownFiles()
      .filter((f) => !f.path.startsWith(F.templates + "/") && !f.path.startsWith(F.archive + "/") && f.path !== F.now);
    const taskNames = new Set(files.filter((f) => this.fm(f).type === "task").map((f) => f.basename));
    const byProject = new Map<string, TaskRow[]>();
    const noteGroups: { group: TaskGroup; sort: string }[] = [];
    const routine = (f: TFile, type: unknown, heading: string) =>
      (this.isDaily(f.path) && /^(Shutdown|Habits)$/i.test(heading)) ||
      type === "task" ||
      type === "project-learning" ||
      type === "project-explain" ||
      /^Clean-up$/i.test(heading);

    for (const f of files) {
      const fm = this.fm(f);
      if (fm.type === "task" && fm.status !== "done") {
        const project = this.projectOf(f) ?? NONE;
        const spent = Number(fm.actual_mins) || 0;
        const status = String(fm.status ?? "todo");
        const row: TaskRow = {
          key: f.path,
          title: f.basename,
          sub: `${status}${spent ? ` · ${fmtDur(spent)} spent` : ""}${this.running?.path === f.path ? " · ▶ timing now" : ""}`,
          due: fm.due ? String(fm.due).slice(0, 10) : null,
          priority: parsePriority(fm.priority),
          done: false,
          onToggle: (at) => void this.finishTaskFile(f, at),
          onOpen: () => void this.openFile(f),
        };
        if (keep(row)) {
          const list = byProject.get(project) ?? [];
          list.push(row);
          byProject.set(project, list);
        }
      }
      const content = await this.app.vault.cachedRead(f);
      if (!/\[ \]/.test(content)) continue;
      const rows: TaskRow[] = [];
      for (const it of parseCheckboxes(content)) {
        if (it.done) continue;
        const only = /^\[\[([^\]|]+)(?:\|[^\]]*)?\]\]$/.exec(it.text.trim());
        if (only && taskNames.has(only[1])) continue; // that task is already listed above
        if (!showAll && routine(f, fm.type, it.heading)) continue;
        const row: TaskRow = {
          key: `${f.path}:${it.line}`,
          title: plainText(stripTaskMarks(it.text)),
          sub: it.heading,
          due: dueOf(it.text),
          priority: priorityOfText(it.text),
          done: false,
          onToggle: (at) => void this.toggleCheckbox(f, it.line, it.text, at),
          onOpen: () => void this.openAt(f, it.line),
        };
        if (keep(row)) rows.push(row);
      }
      if (rows.length === 0) continue;
      rows.sort(byPrio); // stable: undated, unprioritised lines keep the note's order
      const daily = this.isDaily(f.path);
      noteGroups.push({ group: { name: daily ? `Day ${f.basename}` : f.basename, rows }, sort: daily ? `0-${f.basename}` : `1-${f.basename}` });
    }
    for (const rows of byProject.values()) rows.sort((a, b) => byPrio(a, b) || a.title.localeCompare(b.title));
    const projectGroups = Array.from(byProject.entries())
      .sort((a, b) => (a[0] === NONE ? 1 : b[0] === NONE ? -1 : a[0] < b[0] ? -1 : 1))
      .map(([name, rows]) => ({ name, rows }));
    // newest day first, then other notes by name
    noteGroups.sort((a, b) => {
      const da = a.sort.startsWith("0-"), db = b.sort.startsWith("0-");
      if (da && db) return a.sort < b.sort ? 1 : -1;
      if (da !== db) return da ? -1 : 1;
      return a.sort < b.sort ? -1 : 1;
    });
    const dated = filter.mode !== "all";
    return [
      { title: "Task notes (tick = finished)", empty: dated ? "No task notes with a date in this range. Menu → Q sets a task's date." : "No open task notes. Menu → T makes one.", groups: projectGroups },
      { title: "Checkboxes in your notes", empty: dated ? "No checkboxes with a 📅 date in this range." : "No open checkboxes anywhere.", groups: noteGroups.map((g) => g.group) },
    ];
  }

  async toggleCheckbox(file: TFile, line: number, text: string, at: DOMRect): Promise<void> {
    let ok = false;
    await this.edit(file, (c) => {
      const next = setCheckbox(c, line, text, true);
      if (next === null) return c;
      ok = true;
      return next;
    });
    if (ok && this.store.settings.celebrate) blossom(activeDocument, at);
    new Notice(ok ? `✔ Ticked in ${file.basename}: ${plainText(text)}` : "That line was changed meanwhile, so nothing was ticked. The list has been refreshed.");
    await this.paintTaskLists();
  }

  async openAt(file: TFile, line: number): Promise<void> {
    await this.app.workspace.getLeaf(false).openFile(file, { eState: { line } });
  }

  /** Makes a notice that opens a note (at a line) when clicked. */
  private noticeOpening(text: string, file: TFile, findLine: string | null, ms = 9000): void {
    const n = new Notice(`${text}\nClick here to open it.`, ms);
    const el = (n as unknown as { noticeEl?: HTMLElement }).noticeEl;
    el?.addEventListener("click", () => {
      void (async () => {
        const lines = (await this.app.vault.read(file)).split("\n");
        const at = findLine ? lines.lastIndexOf(findLine) : -1;
        await this.openAt(file, at >= 0 ? at : lines.length - 1);
      })();
    });
  }

  // ---------- file history: every new file is listed, and notes get a created date ----------

  async onCreated(file: TFile): Promise<void> {
    if (!this.file(file.path)) return; // gone again (renamed or deleted)
    const skip = [F.now, F.history, F.inbox];
    if (skip.includes(file.path) || file.path.startsWith(F.templates + "/") || file.path.startsWith(".")) return;
    const now = new Date();
    let type = file.extension === "md" ? "note" : file.extension;
    if (file.extension === "md") {
      await this.app.fileManager.processFrontMatter(file, (m) => {
        if (!m.created) m.created = `${ymd(now)} ${hhmm(now)}`;
        if (!m.type) m.type = "note";
        type = String(m.type);
      });
    }
    const name = file.extension === "md" ? file.basename : file.name;
    const link = `[[${name}]]`;
    const folder = file.path.includes("/") ? file.path.slice(0, file.path.lastIndexOf("/")) : "vault root";
    const line = `- ${ymd(now)} ${hhmm(now)} · ${link} · ${folder} · ${type}`;
    const hist = this.file(F.history) ?? (await this.createNote(F.history, "# File History\n\n## Log\n"));
    await this.edit(hist, (c) => {
      if (c.includes(`· ${link} ·`)) return c; // already listed (for example, created on the other device)
      const i = c.indexOf("## Log");
      if (i === -1) return c.replace(/\s+$/, "") + `\n\n## Log\n${line}\n`;
      const lineEnd = c.indexOf("\n", i);
      const at = lineEnd === -1 ? c.length : lineEnd + 1;
      return c.slice(0, at) + line + "\n" + c.slice(at); // newest on top
    });
  }

  // ---------- menu ----------

  menuItems(): (MenuItem & { id: string })[] {
    const r = this.running;
    const p = this.paused;
    const item = (key: string, id: string, group: string, label: string, run: () => unknown, hint?: string) =>
      ({ key, id, group, label, hint, run: () => void run() });
    // The everyday buttons come first, in plain words. Everything else is under "Sometimes".
    // (Picking the task and where to write live on the Start screen, so they have no buttons of their own.)
    const DAY = "Every day";
    const MORE = "Sometimes";
    return [
      item("s", "toggle-timer", DAY, r ? "⏹ Stop" : `⏱ ${TASK_TIMER}`, () => this.toggle(), r ? r.label || r.title : "start, stop or log time · Ctrl+Shift+K"),
      item("j", "jot", DAY, `✏️ ${QUICK_LOG}`, () => this.jot(), "log an action, e.g. 3:00 ate lunch · Ctrl+Shift+J"),
      item("c", "pause-timer", DAY, r ? "⏸ Pause" : p ? "▶ Continue" : "⏸ Pause", () => this.pauseOrContinue(), r ? "for a break" : p ? p.title : "nothing is running"),
      item("i", "interrupted", DAY, "⚡ Something came up", () => this.interrupted(), "call, message, a person"),
      item("t", "new-task", DAY, "➕ New task", () => this.newTask(), r ? "add it, or switch to it" : "start it, or add it"),
      item("d", "finish-task", DAY, "✅ Task done", () => this.finishTask()),
      item("a", "all-tasks", DAY, "📋 See all tasks", () => this.openPath(F.allTasks), "by date and priority"),

      item("e", "step-done", MORE, "Next step", () => this.stepDone(), "gives each step its own time"),
      item("b", "back", MORE, "Go back to my task", () => this.goBack(), r?.back ? r.back.title : "after something came up"),
      item("r", "resume-task", MORE, "Open an old task", () => this.resumeTask(), "and start it"),
      item("q", "date-priority", MORE, "Date & priority", () => this.setDatePriority()),
      item("z", "undo-last-log", MORE, "Undo last log", () => this.undoLast()),
      item("m", "start-meeting", MORE, "Meeting", () => this.startMeeting()),
      item("v", "capture-clipboard", MORE, "Save copied text", () => this.captureClipboard()),
      item("p", "process-inbox", MORE, `Clear the Inbox${this.inboxCount ? ` (${this.inboxCount})` : ""}`, () => this.processInbox()),
      item("u", "copy-status", MORE, "Copy today's status", () => this.copyStatus()),
      item("w", "weekly-report", MORE, "This week's report", () => this.weeklyReport()),
      item("o", "open-today", MORE, "Today's note", () => this.openToday()),
      item("h", "open-home", MORE, "Home (scoreboard)", () => this.openPath(F.home)),
      item("n", "new-project", MORE, "New project", () => this.newProject()),
      item("f", "file-history", MORE, "File history", () => this.openPath(F.history)),
      item("k", "check-hotkeys", MORE, "Check hotkeys", () => this.checkHotkeys(false)),
      item("x", "remove-samples", MORE, "Remove samples", () => this.askRemoveSamples()),
    ];
  }

  async openMenu(): Promise<void> {
    const r = this.running;
    const inbox = this.inboxCount ? ` · 📥 ${this.inboxCount} in Inbox` : "";
    const paused = this.paused ? ` · ⏸ ${this.paused.title} paused` : "";
    const status = r
      ? `▶ ${r.title} · ${fmtDur(Math.max(0, Math.round((Date.now() - r.start) / 60000)))}${paused}${inbox}`
      : `Nothing is being timed · today ${fmtDur(this.todayTotal)}${paused}${inbox}`;
    new MenuModal(this.app, status, this.menuItems(), this.manifest.version).open();
  }

  /** Reports any other command that uses the same key as Start/stop or Note the time. Uses Obsidian internals, so it fails softly. */
  checkHotkeys(quietIfOk: boolean): void {
    try {
      /* eslint-disable @typescript-eslint/no-explicit-any */
      const app = this.app as any;
      const get = (id: string): { modifiers: string[]; key: string }[] =>
        app.hotkeyManager.getHotkeys(id) ?? app.hotkeyManager.getDefaultHotkeys(id) ?? [];
      const norm = (hk: { modifiers: string[]; key: string }) =>
        hk.modifiers.map((m) => (m === "Mod" ? (Platform.isMacOS ? "Meta" : "Ctrl") : m)).sort().join("+") + "+" + String(hk.key).toLowerCase();
      const ours: [string, string][] = [
        [`${this.manifest.id}:start-stop-log`, TASK_TIMER],
        [`${this.manifest.id}:jot`, QUICK_LOG],
        [`${this.manifest.id}:open-menu`, MENU_NAME],
      ];
      const problems: string[] = [];
      for (const [mine, label] of ours) {
        const myKeys = get(mine).map(norm);
        if (myKeys.length === 0) {
          problems.push(`"${label}" has no key. Set one in Settings → Hotkeys → search "${label}".`);
          continue;
        }
        const clashes: string[] = [];
        for (const [id, cmd] of Object.entries(app.commands.commands as Record<string, { name: string }>)) {
          if (id !== mine && get(id).some((hk) => myKeys.includes(norm(hk)))) clashes.push(cmd.name);
        }
        if (clashes.length) problems.push(`⚠ The "${label}" key is also used by: ${clashes.join(", ")}.`);
      }
      if (problems.length) {
        new Notice(`${problems.join("\n")}\nChange it in Settings → Hotkeys.`, 20000);
      } else if (!quietIfOk) {
        new Notice("✔ No conflict: Ctrl+Shift+K, Ctrl+Shift+J and Ctrl+Shift+M are used by nothing else in this vault.", 8000);
      }
    } catch {
      if (!quietIfOk) new Notice('Could not check automatically. Open Settings → Hotkeys, search "Work OS": Obsidian marks a clashing key in red.', 12000);
    }
  }

  // ---------- helpers ----------

  async save(): Promise<void> {
    await this.saveData(this.store);
  }

  today(): string {
    return ymd(new Date());
  }

  private file(path: string): TFile | null {
    const f = this.app.vault.getAbstractFileByPath(path);
    return f instanceof TFile ? f : null;
  }

  private async ensureFolder(path: string): Promise<void> {
    let cur = "";
    for (const part of path.split("/").filter(Boolean)) {
      cur = cur ? `${cur}/${part}` : part;
      if (!this.app.vault.getAbstractFileByPath(cur)) {
        try {
          await this.app.vault.createFolder(cur);
        } catch {
          /* already there */
        }
      }
    }
  }

  private async createNote(path: string, content: string): Promise<TFile> {
    const existing = this.file(path);
    if (existing) return existing;
    await this.ensureFolder(path.split("/").slice(0, -1).join("/"));
    return this.app.vault.create(path, content);
  }

  /** Every write goes through here so cached numbers never go stale. */
  private async edit(file: TFile, fn: (content: string) => string): Promise<void> {
    await this.app.vault.process(file, fn);
    this.dayCache.delete(file.path);
  }

  /** A template from the templates folder; the daily one may be set on its own. Falls back to a built-in one. */
  private async tpl(name: string): Promise<string> {
    const own = name === "Daily" ? this.store.settings.dailyTemplate.trim() : "";
    // "Task Note" is looked up as Task_Note.md first, then with the old spaced name
    const names = [fileSlug(name), name, LEGACY_TEMPLATE[name]].filter((n): n is string => !!n);
    const paths = own ? [own.endsWith(".md") ? own : `${own}.md`] : names.map((n) => inFolder(F.templates, `${n}.md`));
    const f = paths.map((p) => this.file(normalizePath(p))).find((x): x is TFile => x !== null);
    return f ? this.app.vault.read(f) : FALLBACK[name] ?? "";
  }

  private async openFile(file: TFile): Promise<void> {
    await this.app.workspace.getLeaf(false).openFile(file);
  }

  /** The notes the add-on needs, made from built-in starters when they are missing (for example in a new vault). */
  private starterFor(path: string): string | null {
    if (path === F.home) return STARTER.home;
    if (path === F.allTasks) return STARTER.allTasks;
    if (path === F.tasksFile) return STARTER.tasksFile;
    return null;
  }

  private async openPath(path: string): Promise<void> {
    const starter = this.starterFor(path);
    const f = this.file(path) ?? (starter !== null ? await this.createNote(path, starter) : null);
    if (f) await this.openFile(f);
    else new Notice(`Could not find ${path}`);
  }

  private applyTimer: number | null = null;

  /** Settings changed: rebuild the paths and everything drawn from them, once typing pauses. */
  scheduleApply(): void {
    if (this.applyTimer !== null) window.clearTimeout(this.applyTimer);
    this.applyTimer = window.setTimeout(() => {
      this.applyTimer = null;
      applyFolders(this.store.settings.folders);
      this.dayCache.clear();
      void (async () => {
        await this.loadRunning();
        await this.refreshInbox();
        await this.refreshAll();
        await this.paintTaskLists();
      })();
    }, 600);
  }

  /** For the settings: where today's note is, with the current folder and name format. */
  todayPathPreview(): string {
    const s = this.store.settings;
    return inFolder(cleanFolder(s.folders.daily), `${moment().format(s.dailyFormat || "YYYY-MM-DD")}.md`);
  }

  /**
   * Reads the daily-note folder, name format and template from Periodic Notes or Obsidian's Daily notes, and the
   * templates folder from Obsidian's Templates. Returns what was found, or "" if nothing.
   */
  async detectFromVault(): Promise<string> {
    const adapter = this.app.vault.adapter;
    const dir = this.app.vault.configDir;
    const readJson = async (path: string): Promise<Record<string, unknown> | null> => {
      try {
        if (!(await adapter.exists(path))) return null;
        const v: unknown = JSON.parse(await adapter.read(path));
        return v && typeof v === "object" ? (v as Record<string, unknown>) : null;
      } catch {
        return null;
      }
    };
    const str = (o: unknown, k: string): string => {
      const v = o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined;
      return typeof v === "string" ? v : "";
    };
    const periodic = await readJson(`${dir}/plugins/periodic-notes/data.json`);
    const sets = periodic?.calendarSets;
    const fromSet = Array.isArray(sets) && sets.length ? (sets[0] as Record<string, unknown>).day : undefined;
    const day = periodic?.daily ?? fromSet ?? (await readJson(`${dir}/daily-notes.json`));
    const week = periodic?.weekly;
    const templates = await readJson(`${dir}/templates.json`);

    const s = this.store.settings;
    const found: string[] = [];
    if (day) {
      const folder = str(day, "folder");
      const format = str(day, "format");
      const template = str(day, "template") || str(day, "templatePath");
      if (folder) found.push(`daily folder "${(s.folders.daily = cleanFolder(folder))}"`);
      if (format) found.push(`name ${(s.dailyFormat = format)}`);
      if (template) found.push(`template "${(s.dailyTemplate = template.replace(/\.md$/, ""))}"`);
    }
    const weekFolder = str(week, "folder");
    if (weekFolder) found.push(`weekly folder "${(s.folders.weekly = cleanFolder(weekFolder))}"`);
    const tplFolder = str(templates, "folder");
    if (tplFolder) found.push(`templates "${(s.folders.templates = cleanFolder(tplFolder))}"`);
    await this.save();
    this.scheduleApply();
    return found.join(", ");
  }

  /** Makes the folders and the few notes Work OS needs, without touching anything that already exists. */
  async setUpVault(): Promise<void> {
    const f = this.store.settings.folders;
    for (const folder of [f.daily, f.tasks, f.projects, f.templates, f.inbox, f.system, F.looseTasks]) if (folder) await this.ensureFolder(folder);
    for (const path of [F.home, F.allTasks, F.tasksFile]) if (!this.file(path)) await this.createNote(path, this.starterFor(path) ?? "");
    await this.inboxFile();
    await this.ensureDaily(this.today());
    await this.refreshInbox();
    await this.refreshAll();
    new Notice("✔ Work OS is set up in this vault. Press Ctrl+Shift+K to start.", 8000);
  }

  async openToday(): Promise<void> {
    await this.openFile(await this.ensureDaily(this.today()));
  }

  /**
   * The date (YYYY-MM-DD) of a daily note, or null if the path is not one. A daily note sits in the daily folder and is
   * named with the daily date format (which may include subfolders, e.g. YYYY/MM/YYYY-MM-DD). A note named like
   * 2026-11-19 in a subfolder of the daily folder (or the old 01 Daily folder) also counts.
   */
  private dailyDate(path: string): string | null {
    if (!path.endsWith(".md")) return null;
    const inDaily = !F.daily || path.startsWith(F.daily + "/");
    if (!inDaily && !path.startsWith(LEGACY_DAILY + "/")) return null;
    if (inDaily) {
      const rel = (F.daily ? path.slice(F.daily.length + 1) : path).replace(/\.md$/, "");
      const m = moment(rel, this.store.settings.dailyFormat, true);
      if (m.isValid()) return m.format("YYYY-MM-DD");
    }
    const base = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    return DATE_NAME.test(base) ? base : null;
  }

  /** The heading logs are written under (from the settings). */
  private logH(): string {
    return asHeading(this.store.settings.logHeading, TIME_LOG);
  }

  /** Headings logs are read from: the chosen one, plus the old default so earlier logs keep counting. */
  private logHeadings(): string[] {
    const h = this.logH();
    return h === DEFAULT_LOG_HEADING ? [h] : [h, DEFAULT_LOG_HEADING];
  }

  private notesH(): string {
    return asHeading(this.store.settings.notesHeading, JOTS);
  }

  private isDaily(path: string): boolean {
    return this.dailyDate(path) !== null;
  }

  private fm(file: TFile): Record<string, unknown> {
    return (this.app.metadataCache.getFileCache(file)?.frontmatter ?? {}) as Record<string, unknown>;
  }

  private projectOf(file: TFile): string | null {
    const prefix = F.projects + "/";
    if (file.path.startsWith(prefix)) {
      const parts = file.path.slice(prefix.length).split("/");
      if (parts.length >= 2) return parts[0];
    }
    const raw = this.fm(file).project;
    const p = typeof raw === "string" ? raw.replace(/[[\]]/g, "").trim() : "";
    return p && p !== NONE ? p : null;
  }

  private projects(): string[] {
    const folder = this.app.vault.getAbstractFileByPath(F.projects);
    if (!(folder instanceof TFolder)) return [];
    return folder.children.filter((c) => c instanceof TFolder).map((c) => c.name).sort();
  }

  private pickProject(placeholder: string, extra: string[], cb: (choice: string) => void): void {
    new PickModal<string>(this.app, [...extra, ...this.projects()], (x) => x, placeholder, cb).open();
  }

  /** Where the daily note for a date belongs: the daily folder + the date in the daily format (01 Journal/2026-11-19.md). */
  private dailyPath(date: string): string {
    const name = moment(date, "YYYY-MM-DD").format(this.store.settings.dailyFormat || "YYYY-MM-DD");
    return inFolder(F.daily, `${name}.md`);
  }

  /** The day's note wherever it is (an older one may sit in another subfolder), else a new one from the template. */
  private async ensureDaily(date: string): Promise<TFile> {
    const path = this.dailyPath(date);
    const found = this.file(path) ?? this.app.vault.getMarkdownFiles().find((f) => this.dailyDate(f.path) === date);
    const title = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    return found ?? this.createNote(path, fill(await this.tpl("Daily"), { date, title }));
  }

  /** Journal notes not where the settings say: daily notes in other subfolders or in 01 Daily, and old review notes. */
  nestedDailies(): TFile[] {
    return this.app.vault.getMarkdownFiles().filter((f) => {
      const d = this.dailyDate(f.path);
      return (d !== null && f.path !== this.dailyPath(d)) || LEGACY_REVIEWS.some((folder) => f.path.startsWith(folder + "/"));
    });
  }

  /** Moves every journal note into 01 Journal and removes the folders left empty. Links keep working. */
  async flattenDailies(): Promise<number> {
    let moved = 0;
    const skipped: string[] = [];
    for (const f of this.nestedDailies()) {
      const d = this.dailyDate(f.path);
      const target = d ? this.dailyPath(d) : inFolder(F.daily, f.name);
      await this.ensureFolder(target.split("/").slice(0, -1).join("/"));
      if (this.file(target)) {
        skipped.push(f.basename);
        continue;
      }
      await this.app.fileManager.renameFile(f, target);
      this.dayCache.delete(f.path);
      moved++;
    }
    /** Deletes folders that hold nothing (a leftover .gitkeep placeholder counts as nothing). */
    const removeEmpty = async (path: string, keep: boolean): Promise<void> => {
      const folder = this.app.vault.getAbstractFileByPath(path);
      if (!(folder instanceof TFolder)) return;
      for (const c of [...folder.children]) if (c instanceof TFolder) await removeEmpty(c.path, false);
      const after = this.app.vault.getAbstractFileByPath(path);
      if (keep || !(after instanceof TFolder)) return;
      if (after.children.every((c) => c instanceof TFile && c.name === ".gitkeep")) await this.app.vault.delete(after, true);
    };
    await removeEmpty(F.daily, true);
    await removeEmpty(LEGACY_DAILY, false);
    for (const folder of LEGACY_REVIEWS) await removeEmpty(folder, false);
    await this.refreshAll();
    new Notice(`Moved ${moved} journal note${moved === 1 ? "" : "s"} into ${F.daily}.${skipped.length ? `\nLeft in place (a note with the same date already exists): ${skipped.join(", ")}` : ""}`, 10000);
    return moved;
  }

  // ---------- numbers: always rebuilt from the notes ----------

  async loadDays(): Promise<Days> {
    const projects = new Set(this.projects());
    const files = this.app.vault.getMarkdownFiles();
    const days: Days = {};
    for (const f of files) {
      if (!this.isDaily(f.path)) continue;
      if (this.fm(f).sample === true) continue; // sample days never count
      let d = this.dayCache.get(f.path);
      if (!d) {
        d = parseDaily(await this.app.vault.cachedRead(f), projects, this.logHeadings());
        this.dayCache.set(f.path, d);
      }
      const date = this.dailyDate(f.path);
      if (date) days[date] = { ...d, done: [] };
    }
    for (const f of files) {
      if (f.path.startsWith(F.templates + "/")) continue;
      const fm = this.fm(f);
      if (fm.type !== "task" || fm.status !== "done" || !fm.done || fm.sample === true) continue;
      const date = String(fm.done).slice(0, 10);
      (days[date] ??= emptyDay()).done.push(f.basename);
    }
    return days;
  }

  private async score(days?: Days) {
    const s = this.store.settings;
    return scoreData(days ?? (await this.loadDays()), this.today(), s.dailyGoalMins, s.skipWeekends, this.inboxCount);
  }

  private async paint(el: HTMLElement, days?: Days): Promise<void> {
    try {
      renderScore(el, await this.score(days));
      // what you promised to do right now, at the top of Home
      const r = this.running;
      const shown = r ?? this.paused;
      if (shown) {
        const box = el.ownerDocument.createElement("div");
        box.className = "wos-now";
        const add = (cls: string, text: string) => {
          const s = el.ownerDocument.createElement("span");
          s.className = cls;
          s.textContent = text;
          box.appendChild(s);
        };
        add("wos-now-task", `${r ? "▶ Now" : "⏸ Paused"}: ${shown.label || shown.title}`);
        if (shown.label && !this.isDaily(shown.path)) add("wos-now-what", shown.title);
        add("wos-now-sub", `since ${hhmm(new Date(shown.start))}${r?.target ? ` · focus ${fmtDur(r.target)}` : ""}`);
        el.prepend(box);
      }
    } catch (e) {
      console.error("Work OS Logger: scoreboard", e);
      el.textContent = "Work OS scoreboard could not be drawn. See the developer console.";
    }
  }

  /** Recomputes today's total, the status bar and every scoreboard that is on screen. */
  async refreshAll(): Promise<Days> {
    const days = await this.loadDays();
    this.todayTotal = days[this.today()]?.total ?? 0;
    this.renderStatus();
    for (const el of Array.from(this.boards)) {
      if (!el.isConnected) this.boards.delete(el);
      else await this.paint(el, days);
    }
    return days;
  }

  renderStatus(): void {
    if (!this.statusEl) return;
    const r = this.running;
    const inbox = this.inboxCount > 0 ? ` · 📥 ${this.inboxCount}` : "";
    const p = this.paused;
    if (r) {
      const mins = Math.max(0, Math.floor((Date.now() - r.start) / 60000));
      const where = this.isDaily(r.path) ? "" : ` · ${r.title}`;
      const time = r.target ? `${mins}/${r.target} min` : fmtDur(mins);
      this.statusEl.setText(`▶ ${r.label || r.title}${r.label ? where : ""} · ${time}${p ? " · ⏸" : ""}${inbox}`);
      this.statusEl.setAttribute("aria-label", "Open the Log screen");
      if (r.target && mins >= r.target && this.goalShown !== r.start) {
        this.goalShown = r.start;
        new Notice(`🎯 ${r.target} minutes of focus on "${r.label || r.title}". Well done!\nStop now (S) to save it, or keep going.`, 15000);
      }
    } else if (p) {
      this.statusEl.setText(`⏸ ${p.title} paused · Today ${fmtDur(this.todayTotal)}${inbox}`);
    } else if (this.pin) {
      this.statusEl.setText(`📌 ${this.pin.title} · ⏱ Today ${fmtDur(this.todayTotal)}${inbox}`);
    } else {
      this.statusEl.setText(`⏱ Today ${fmtDur(this.todayTotal)}${inbox}`);
    }
  }

  // ---------- the running timer lives in a note, so it follows you between devices ----------

  async loadRunning(): Promise<void> {
    const f = this.file(F.now);
    const content = f ? await this.app.vault.read(f) : "";
    this.running = parseNow(content);
    this.paused = parsePaused(content);
    this.pin = parsePin(content);
  }

  /** Writes the running timer; the paused one and the pin are kept unless new values are given. */
  async setRunning(t: Timer | null, paused: Timer | null = this.paused, pin: Pin | null = this.pin, lines: LineSync = "sync"): Promise<void> {
    const prev = this.running;
    this.running = t;
    this.paused = paused;
    this.pin = pin;
    this.renderStatus(); // show it at once; the note is written right after
    const text = buildNow(t, paused, pin);
    const f = this.file(F.now);
    if (f) await this.app.vault.process(f, () => text);
    else await this.createNote(F.now, text);
    if (lines === "sync") await this.syncRunningLines(prev, t);
    this.scheduleRefresh(); // the "Now" box on Home
    this.app.workspace.trigger(TIMER_EVENT);
  }

  // ---------- the running line: a session is in the note from the moment it starts ----------

  /** Where a running timer's line goes and what it says. Same places and wording as the finished line will have. */
  private runningLines(t: Timer): { task: TFile | null; taskLine: string; date: string; dailyLine: string; toDaily: boolean } {
    const start = new Date(t.start);
    const date = ymd(start);
    const file = this.file(t.path);
    const timedDaily = this.isDaily(t.path);
    const k = kindOf(t.activity ?? (t.kind === "meeting" ? "meeting" : "work"));
    const title = timedDaily ? (k.id === "interrupt" ? "Interruption" : "General work") : file ? file.basename : t.title;
    const project = file && !timedDaily ? this.projectOf(file) : null;
    const what = t.label ?? "";
    const isTask = !!file && !timedDaily;
    const logTo = this.store.settings.logTo;
    const links = timedDaily ? title : `[[${title}]]${project && project !== title ? ` · [[${project}]]` : ""}`;
    const since = `${hhmm(start)}-…`;
    const goal = t.target ? ` · focus ${fmtDur(t.target)}` : "";
    const detail = withIntent(what, t.intent);
    return {
      task: isTask && logTo !== "daily" ? file : null,
      taskLine: `- ${date} ${since} ⏳ ${k.emoji}${detail ? " " + detail : ""} · running${goal} ${RUN_MARK}`,
      date,
      dailyLine: `- ${since} ⏳ ${k.emoji} ${links}${detail ? " — " + detail : ""} · running${goal} ${RUN_MARK}`,
      toDaily: !isTask || logTo !== "task",
    };
  }

  /** Writes only when the text really changes, so sync tools and open editors are not disturbed for nothing. */
  private async editIfChanged(file: TFile, fn: (content: string) => string): Promise<void> {
    const before = await this.app.vault.read(file);
    if (fn(before) !== before) await this.edit(file, fn);
  }

  /** Puts the running line into the task note and/or today's note (as "Log to" says), or updates it in place. */
  private async writeRunningLines(t: Timer): Promise<void> {
    const l = this.runningLines(t);
    const top = this.store.settings.newestFirst;
    const own = this.isDaily(t.path) ? null : this.file(t.path);
    if (l.task) await this.editIfChanged(l.task, (c) => upsertRunningLine(c, this.logH(), l.taskLine, top));
    else if (own) await this.editIfChanged(own, removeRunningLines);
    const daily = l.toDaily ? await this.ensureDaily(l.date) : this.file(this.dailyPath(l.date));
    if (daily) await this.editIfChanged(daily, (c) => (l.toDaily ? upsertRunningLine(c, this.logH(), l.dailyLine, top) : removeRunningLines(c)));
  }

  /** Removes a timer's running line from its note and its day's note. */
  private async clearRunningLines(t: Timer): Promise<void> {
    for (const path of new Set([t.path, this.dailyPath(ymd(new Date(t.start)))])) {
      const f = this.file(path);
      if (f) await this.editIfChanged(f, removeRunningLines);
    }
  }

  /** Never lets a note-writing problem stop the timer itself. */
  private async safeLines(what: string, run: () => Promise<void>): Promise<void> {
    try {
      await run();
    } catch (e) {
      console.error(`Work OS Logger: running line (${what})`, e);
    }
  }

  // ---------- focus: check-ins at a set interval, a reward for holding focus, and a "Working on" banner ----------

  private focusWhat(r: Timer): string {
    return r.label ? (this.isDaily(r.path) ? r.label : `${r.label} · ${r.title}`) : this.isDaily(r.path) ? "General work" : r.title;
  }

  /** Every second: keeps the banner's clock live and opens a check-in when one is due. */
  private focusTick(): void {
    const r = this.running;
    this.renderBanner(r);
    if (!r) {
      this.nextCheck = null;
      return;
    }
    const every = this.store.settings.checkInMins;
    if (every <= 0 || r.activity === "interrupt" || r.kind === "meeting") return;
    if (!this.nextCheck || this.nextCheck.start !== r.start) this.nextCheck = { start: r.start, at: r.start + every * 60000 };
    if (Date.now() < this.nextCheck.at || this.checkOpen) return;
    this.askFocus(r);
  }

  askFocus(r: Timer): void {
    if (this.checkOpen) return;
    this.checkOpen = true;
    this.nextCheck = { start: r.start, at: Date.now() + Math.max(1, this.store.settings.checkInMins) * 60000 };
    const what = this.focusWhat(r);
    if (!document.hasFocus() && typeof Notification === "function") {
      // a desktop notification, made on this computer; nothing is sent anywhere
      new Notification("Focus check-in", { body: `Still on: ${what}?${r.intent ? `\n🎯 ${r.intent}` : ""}`, silent: false });
    }
    const mins = Math.max(0, Math.round((Date.now() - r.start) / 60000));
    new FocusCheckModal(this.app, what, mins, (a) => {
      this.checkOpen = false;
      void this.recordFocus(a, r.intent ? `${what} (🎯 ${r.intent})` : what);
    }, r.intent ?? "").open();
  }

  private async recordFocus(answer: FocusAnswer, what: string): Promise<void> {
    if (answer !== "skip") {
      this.store.focus = tallyFocus(this.store.focus, this.today(), answer);
      await this.save();
    }
    const t = this.store.focus ?? tallyFocus(null, this.today(), "skip");
    new Notice(focusMessage(t, answer, what), answer === "held" ? 6000 : 8000);
    if (answer === "park") this.captureInbox();
    this.renderStatus();
  }

  pickCheckIn(): void {
    const label = (m: number) => (m === 0 ? "Off: no check-ins" : `Every ${m} minutes`) + (m === this.store.settings.checkInMins ? "  ✓" : "");
    new PickModal<number>(this.app, [...CHECK_IN_CHOICES], label, "Remind me to check my focus…", (m) => {
      void (async () => {
        this.store.settings.checkInMins = m;
        const r = this.running;
        this.nextCheck = r && m > 0 ? { start: r.start, at: Date.now() + m * 60000 } : null;
        await this.save();
        new Notice(m === 0 ? "Focus check-ins are off." : `🎯 I'll ask every ${m} minutes while a timer runs.`);
      })();
    }).open();
  }

  /** The pill that says what you are on, how long, and when the next check-in comes. */
  private renderBanner(r: Timer | null): void {
    const show = !!r && this.store.settings.focusBanner && this.bannerHiddenFor !== r.start;
    if (!show || !r) {
      this.bannerEl?.remove();
      this.bannerEl = null;
      return;
    }
    if (!this.bannerEl) {
      const el = document.body.createDiv({ cls: "wos-focus-banner", attr: { role: "region", "aria-label": "Current focus" } });
      el.createSpan({ cls: "wos-fb-dot", attr: { "aria-hidden": "true" } });
      const main = el.createEl("button", { cls: "wos-fb-main", attr: { "aria-label": "Open the Log screen" } });
      main.createSpan({ cls: "wos-fb-kicker", text: "Working on" });
      main.createSpan({ cls: "wos-fb-what" });
      main.createSpan({ cls: "wos-fb-intent" });
      main.addEventListener("click", () => this.openQuickLog());
      el.createSpan({ cls: "wos-fb-time" });
      el.createSpan({ cls: "wos-fb-next" });
      const check = el.createEl("button", { cls: "wos-fb-btn", text: "🎯", attr: { "aria-label": "Check in now", title: "Check in now" } });
      check.addEventListener("click", () => this.running && this.askFocus(this.running));
      const stop = el.createEl("button", { cls: "wos-fb-btn", text: "■", attr: { "aria-label": "Stop the timer", title: "Stop" } });
      stop.addEventListener("click", () => void this.requestStop(false));
      const hide = el.createEl("button", { cls: "wos-fb-btn", text: "×", attr: { "aria-label": "Hide this banner until the next timer", title: "Hide" } });
      hide.addEventListener("click", () => {
        this.bannerHiddenFor = this.running?.start ?? null;
        this.renderBanner(this.running);
      });
      this.bannerEl = el;
    }
    const el = this.bannerEl;
    const set = (sel: string, text: string) => {
      const x = el.querySelector(sel);
      if (x && x.textContent !== text) x.textContent = text;
    };
    const elapsed = Date.now() - r.start;
    set(".wos-fb-what", this.focusWhat(r));
    set(".wos-fb-intent", r.intent ? `🎯 ${r.intent}` : "");
    set(".wos-fb-time", r.target ? `${clock(elapsed)} / ${clock(r.target * 60000)}` : clock(elapsed));
    const nc = this.nextCheck && this.nextCheck.start === r.start ? this.nextCheck.at - Date.now() : null;
    const run = this.store.focus?.run ?? 0;
    set(".wos-fb-next", nc !== null && nc > 0 ? `check-in ${Math.ceil(nc / 60000)}m${run > 0 ? ` · 🎯×${run}` : ""}` : run > 0 ? `🎯×${run}` : "");
    el.toggleClass("is-over", !!r.target && elapsed >= r.target * 60000);
  }

  private async syncRunningLines(prev: Timer | null, t: Timer | null): Promise<void> {
    await this.safeLines("sync", async () => {
      if (!t) {
        if (prev) await this.clearRunningLines(prev); // cleared without logging (discard, pause without keeping)
        return;
      }
      if (prev && timerKey(prev) === timerKey(t)) return;
      // a new segment or another note: drop the old line so the new one lands in time order
      if (prev && (prev.start !== t.start || prev.path !== t.path)) await this.clearRunningLines(prev);
      await this.writeRunningLines(t);
    });
  }

  // ---------- inbox ----------

  private async inboxFile(): Promise<TFile> {
    return this.file(F.inbox) ?? this.createNote(F.inbox, await this.tpl("Inbox"));
  }

  /** Notes dropped into the Inbox folder (anything except the Inbox list itself). */
  private looseNotes(): TFile[] {
    const folder = this.app.vault.getAbstractFileByPath(F.inboxFolder);
    if (!(folder instanceof TFolder)) return [];
    return folder.children.filter((c): c is TFile => c instanceof TFile && c.extension === "md" && c.path !== F.inbox);
  }

  async refreshInbox(): Promise<void> {
    const f = this.file(F.inbox);
    this.inboxCount = (f ? inboxItems(await this.app.vault.read(f)).length : 0) + this.looseNotes().length;
    this.renderStatus();
  }

  captureInbox(): void {
    new PromptModal(this.app, "Capture to Inbox (your timer keeps running)", (v) => void this.addToInbox(v)).open();
  }

  async addToInbox(text: string): Promise<void> {
    const clean = oneLine(text);
    if (!clean) return;
    const now = new Date();
    const line = `- ${clean} (${ymd(now).slice(5)} ${hhmm(now)})`;
    await this.edit(await this.inboxFile(), (c) => insertUnderHeading(c, INBOX_ITEMS, line));
    await this.refreshInbox();
    await this.refreshAll();
    new Notice(`📥 Saved to Inbox (${this.inboxCount} waiting). Back to work.`);
  }

  async processInbox(): Promise<void> {
    const f = await this.inboxFile();
    type Entry = { label: string; raw?: string; text?: string; note?: TFile };
    const entries: Entry[] = [
      ...inboxItems(await this.app.vault.read(f)).map((it) => ({ label: it.text, raw: it.raw, text: it.text })),
      ...this.looseNotes().map((n) => ({ label: `📄 Note: ${n.basename}`, note: n })),
    ];
    if (entries.length === 0) {
      new Notice("📭 Inbox is empty.");
      return;
    }
    const lineActions = ["Do it now (task + timer)", "Task for later", "Small to-do (Tasks list)", "Save to a project's Info & Messages", "Delete (not needed)"];
    const noteActions = ["Open it", "Move into a project folder", "Move to Archive", "Delete (not needed)"];
    new PickModal<Entry>(this.app, entries, (e) => e.label, `${entries.length} in Inbox: pick one to decide`, (entry) => {
      const note = entry.note;
      if (note) {
        new PickModal<string>(this.app, noteActions, (x) => x, note.basename, (action) => void this.resolveInboxNote(note, noteActions.indexOf(action))).open();
      } else {
        new PickModal<string>(this.app, lineActions, (x) => x, stripStamp(entry.text ?? ""), (action) => {
          void this.resolveInbox(entry.raw ?? "", entry.text ?? "", lineActions.indexOf(action));
        }).open();
      }
    }).open();
  }

  /** A whole note sitting in the Inbox folder. action: 0 open, 1 move to project, 2 archive, 3 delete */
  async resolveInboxNote(note: TFile, action: number, project?: string): Promise<void> {
    if (action === 0) {
      await this.openFile(note);
      return;
    }
    if (action === 1 && project === undefined) {
      this.pickProject("Move into which project?", [], (p) => void this.resolveInboxNote(note, action, p));
      return;
    }
    if (action === 3) {
      await this.app.vault.trash(note, false);
    } else {
      const folder = action === 1 ? `${pre(F.projects)}${project}` : F.archive;
      await this.ensureFolder(folder);
      const target = this.file(`${folder}/${note.name}`) ? `${folder}/${note.basename}_from_Inbox.md` : `${folder}/${note.name}`;
      await this.app.fileManager.renameFile(note, target);
    }
    await this.refreshInbox();
    await this.refreshAll();
    if (this.inboxCount === 0) new Notice("📭 Inbox zero! Nothing left waiting.", 6000);
    else await this.processInbox();
  }

  /** action: 0 do now, 1 task later, 2 small to-do, 3 project info, 4 delete */
  async resolveInbox(raw: string, text: string, action: number, project?: string | null): Promise<void> {
    const clean = stripStamp(text);
    const name = safeName(clean).slice(0, 80).trim();
    const needsProject = action === 0 || action === 1 || action === 3;
    if (needsProject && project === undefined) {
      this.pickProject("Which project?", action === 3 ? [] : [NONE], (p) => void this.resolveInbox(raw, text, action, p === NONE ? null : p));
      return;
    }
    if (action === 0 || action === 1) {
      await this.createTask(name, project ?? null, { start: action === 0, open: action === 0, asked: clean, ask: action === 0 });
    } else if (action === 2) {
      const list = this.file(F.tasksFile);
      if (list) await this.edit(list, (c) => insertUnderHeading(c, "## Next (this week)", `- [ ] ${clean}`));
    } else if (action === 3 && project) {
      await this.appendInfo(project, clean, true);
    }
    await this.edit(await this.inboxFile(), (c) => removeExactLine(c, raw));
    await this.refreshInbox();
    await this.refreshAll();
    if (this.inboxCount === 0) new Notice("📭 Inbox zero! Nothing left waiting.", 6000);
    else if (action !== 0) await this.processInbox();
  }

  // ---------- sample data ----------

  askRemoveSamples(): void {
    const yes = "Yes, remove all sample notes";
    new PickModal<string>(this.app, [yes, "Cancel"], (x) => x, "Remove the sample project, tasks, days and meeting?", (pick) => {
      if (pick === yes) void this.removeSamples();
    }).open();
  }

  /** Samples are notes with the property `sample: true`, plus list lines marked "(sample)". They go to the vault's trash. */
  async removeSamples(): Promise<number> {
    const timed = this.running ? this.file(this.running.path) : null;
    if (timed && this.fm(timed).sample === true) await this.setRunning(null);
    const parked = this.paused ? this.file(this.paused.path) : null;
    if (parked && this.fm(parked).sample === true) await this.setRunning(this.running, null);
    const samples = this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).sample === true);
    const folders = new Set<string>();
    for (const f of samples) {
      const m = new RegExp(`^${escapeRe(F.projects)}/([^/]+)/\\1\\.md$`).exec(f.path);
      if (m) folders.add(`${pre(F.projects)}${m[1]}`); // a sample project: remove its whole folder
    }
    for (const f of samples) {
      if (this.file(f.path)) await this.app.vault.trash(f, false);
      this.dayCache.delete(f.path);
    }
    for (const path of folders) {
      const folder = this.app.vault.getAbstractFileByPath(path);
      if (folder) await this.app.vault.trash(folder, false);
    }
    const names = new Set(samples.map((f) => f.basename));
    const isSampleLine = (l: string) =>
      l.includes(SAMPLE_MARK) || Array.from(l.matchAll(/\[\[([^\]|]+)/g)).some((x) => names.has(x[1]));
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (f.path.startsWith(F.templates + "/")) continue;
      const text = await this.app.vault.read(f);
      if (!text.includes(SAMPLE_MARK) && !Array.from(names).some((n) => text.includes(`[[${n}`))) continue;
      await this.edit(f, (c) => {
        let inCode = false;
        return c
          .split("\n")
          .filter((l) => {
            if (/^\s*(```|~~~)/.test(l)) inCode = !inCode;
            return inCode || !(/^\s*[-*|]/.test(l) && isSampleLine(l));
          })
          .join("\n");
      });
      if (this.isDaily(f.path)) await this.stampDaily(f);
    }
    await this.refreshInbox();
    await this.refreshAll();
    new Notice(`Removed ${samples.length} sample notes. They are in this vault's trash if you want them back.`, 8000);
    return samples.length;
  }

  // ---------- timer ----------

  async toggle(): Promise<void> {
    await this.loadRunning(); // the other device may have started or stopped it
    if (this.running) return this.requestStop(false);
    const f = this.pinnedFile() ?? this.app.workspace.getActiveFile();
    if (this.paused && (!f || f.path === this.paused.path)) return this.continuePaused();
    this.beginTask(f);
  }

  /**
   * Every start goes through here: a small promise first (task, what you will do, how long), then the clock.
   * Saying what you will do before starting is what keeps you on it.
   */
  beginTask(file: TFile | null, opts: { back?: Back | null; text?: string } = {}): void {
    const task = file && !this.isDaily(file.path) && file.extension === "md" ? file : null;
    const state = this.sessionState(task, false);
    if (opts.text) state.text = opts.text;
    new SessionModal(
      this.app,
      state,
      (v) => void this.submitSession(v, false, opts.back ?? null),
      () => void this.openMenu(),
      (q) => this.taskSuggestions(q),
    ).open();
  }

  /**
   * Suggestions for the Task box. Empty box: the remembered task, open task notes, then recently opened notes.
   * Typing: every note in the vault whose name or folder matches, names starting with the text first.
   */
  taskSuggestions(query: string): TFile[] {
    const usable = (f: TFile | null): f is TFile =>
      !!f && f.extension === "md" && !this.isDaily(f.path) && f.path !== F.now && !f.path.startsWith(F.templates + "/");
    const q = query.trim().toLowerCase();
    if (!q) {
      const seen = new Set<string>();
      const out: TFile[] = [];
      const add = (f: TFile | null) => {
        if (usable(f) && !seen.has(f.path)) {
          seen.add(f.path);
          out.push(f);
        }
      };
      add(this.pinnedFile());
      this.openTasks().forEach(add);
      for (const p of this.app.workspace.getLastOpenFiles()) add(this.file(p));
      return out.slice(0, 30);
    }
    const score = (f: TFile): number => {
      const name = f.basename.toLowerCase();
      if (name.startsWith(q)) return 0;
      if (name.includes(q)) return 1;
      return f.path.toLowerCase().includes(q) ? 2 : 3;
    };
    return this.app.vault
      .getMarkdownFiles()
      .filter((f) => usable(f) && score(f) < 3)
      .sort((a, b) => score(a) - score(b) || a.basename.localeCompare(b.basename))
      .slice(0, 30);
  }

  /** What the Session screen shows, from memory only, so it opens at once. `editRunning` = edit and stop the running timer. */
  private sessionState(task: TFile | null, editRunning: boolean): SessionState {
    const r = editRunning ? this.running : null;
    const at = r ? new Date(r.start) : new Date();
    const picked = task ?? this.pinnedFile();
    return {
      running: r ? { title: r.label ? `${r.label} · ${this.isDaily(r.path) ? "today's note" : r.title}` : r.title, isTask: !this.isDaily(r.path) } : null,
      task: picked?.path ?? "",
      taskLabel: picked?.basename ?? "",
      writeTo: this.store.settings.logTo,
      focus: this.store.settings.focusMins,
      day: ymd(at),
      start: hhmm(at),
      text: r?.label ?? "",
    };
  }

  /**
   * The one place the Session screen lands.
   * Starting: no end time = the clock starts (from the start time, which may be earlier than now); with an end time = a
   * finished entry is saved at once. The picked task becomes the pinned one and every choice is remembered.
   * Timing: Stop saves with the (possibly corrected) start and end, after the ✅ 🟡 😵 tap; "keep going" only saves the changes.
   */
  async submitSession(v: SessionValues, editRunning: boolean, back: Back | null): Promise<void> {
    const at = (time: string) => new Date(`${v.day}T${time}:00`).getTime();
    const startMs = Math.min(at(v.start), Date.now());
    const endMs = v.end ? at(v.end) : null;
    this.store.settings.logTo = v.writeTo;
    if (!editRunning && endMs === null) this.store.settings.focusMins = v.focus;
    await this.save();
    await this.loadRunning();

    const r = this.running;
    if (editRunning) {
      if (!r) {
        new Notice("The timer was already stopped (maybe on your other device).");
        return;
      }
      const edited: Timer = { ...r, start: startMs, label: v.text };
      if (v.keepRunning) {
        await this.setRunning(edited);
        new Notice(`▶ Still going: ${v.text}, since ${hhmm(new Date(startMs))}.`);
        return;
      }
      const end = endMs ?? Date.now();
      if (end - startMs < 60000) {
        new Notice("Less than a minute, so nothing was saved. The timer is still running.");
        return;
      }
      this.askOutcome(edited, (mark) => {
        void (async () => {
          this.running = edited;
          await this.stopTimer({ at: end, mins: Math.round((end - startMs) / 60000), mark });
          this.offerBack(r);
        })();
      });
      return;
    }

    const task = v.task ? this.file(v.task) : null;
    if (v.task && !task) {
      new Notice("That task note is gone. Pick another one.");
      return;
    }
    // the task you pick is remembered for next time; "No task" clears it
    await this.setRunning(this.running, this.paused, task ? { path: task.path, title: task.basename } : null);
    const file = task ?? (await this.ensureDaily(v.day));
    const kind = this.fm(file).type === "meeting" ? "meeting" : "work";
    const activity = kind === "meeting" ? "meeting" : "work";
    if (endMs === null) {
      await this.startTimer(file, kind, { at: startMs, label: v.text, activity, back, target: v.focus });
      return;
    }
    const mins = Math.round((endMs - at(v.start)) / 60000);
    if (mins < 1) {
      new Notice("Less than a minute, so nothing was saved.");
      return;
    }
    this.reward(await this.logSession({ path: file.path, title: file.basename, start: at(v.start), kind, activity, label: v.text }, mins, "", false));
  }

  /**
   * Starts timing a note. With ask, a "What are you doing?" box follows; the clock already runs from the moment
   * of starting, and the answer is attached when picked.
   */
  async startTimer(
    file: TFile,
    kind: "work" | "meeting" = "work",
    opts: { ask?: boolean; activity?: string; label?: string; back?: Back | null; at?: number; target?: number; intent?: string } = {},
  ): Promise<void> {
    const r = this.running;
    if (r) {
      if (r.path === file.path && !opts.back) {
        new Notice(`▶ Already timing "${r.title}"`);
        return;
      }
      await this.stopTimer({ quiet: true, at: opts.at });
    }
    const activity = kind === "meeting" ? "meeting" : opts.activity ?? "work";
    const stillPaused = this.paused && this.paused.path !== file.path ? this.paused : null; // timing the paused note again un-pauses it
    const start = opts.at ?? Date.now();
    await this.setRunning({ path: file.path, title: file.basename, start, kind, activity, label: opts.label ?? "", back: opts.back ?? null, target: opts.target ?? 0, intent: opts.intent ?? "" }, stillPaused);
    this.goalShown = null;
    // every new task session asks for an intention (optional); resuming one that already has it does not
    const askIntent = opts.intent === undefined && kind !== "meeting" && activity !== "interrupt" ? () => this.askIntention(start) : undefined;
    const fm = this.fm(file);
    if (fm.type === "task" && (fm.status === "todo" || fm.status === "waiting")) {
      await this.app.fileManager.processFrontMatter(file, (m) => {
        m.status = "doing";
      });
    }
    const shown = this.isDaily(file.path) ? "today's note" : file.basename;
    if (opts.ask && kind !== "meeting") this.askActivity(`Started on "${file.basename}". What are you doing?`, askIntent);
    else {
      new Notice(`▶ ${opts.label || kindOf(activity).label}\n${shown}${opts.target ? ` · focus ${fmtDur(opts.target)}` : ""}${opts.intent ? `\n🎯 ${opts.intent}` : ""}\nOnly this. Anything else that pops up: Menu → I → remember it for later.`, 7000);
      askIntent?.();
    }
  }

  /** Attaches "what I am doing" to the running timer without changing its start; `then` runs after either answer. */
  askActivity(heading: string, then?: () => void): void {
    const startedAt = this.running?.start;
    new ActivityModal(
      this.app,
      heading,
      (activity, label) => {
        void this.setActivity(activity, label, startedAt);
        then?.();
      },
      () => {
        new Notice(`▶ Timing as ${kindOf(this.running?.activity).emoji} ${kindOf(this.running?.activity).label}`);
        then?.();
      },
    ).open();
  }

  /** The optional "Set your intention" box. The clock is already running; the answer is attached when given. */
  askIntention(startedAt: number): void {
    const r = this.running;
    if (!r || r.start !== startedAt) return;
    const task = this.isDaily(r.path) ? r.label || "this session" : r.title;
    new IntentionModal(this.app, task, (intent) => {
      if (intent) void this.setIntention(intent, startedAt);
    }).open();
  }

  async setIntention(intent: string, startedAt: number): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    if (!r || r.start !== startedAt) return;
    await this.setRunning({ ...r, intent });
    new Notice(`🎯 Intention set: ${intent}\nWhen you stop, you'll be asked if you got there.`, 6000);
  }

  async setActivity(activity: string, label: string, startedAt?: number): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    if (!r || (startedAt !== undefined && r.start !== startedAt)) return;
    await this.setRunning({ ...r, activity, label: label.replace(/\s+/g, " ").trim() });
    const k = kindOf(activity);
    new Notice(`▶ ${k.emoji} ${label || k.label} · ${r.title}`);
  }

  async requestStop(withNote: boolean): Promise<void> {
    const r = this.running;
    if (!r) {
      new Notice("No timer is running.");
      return;
    }
    const at = Date.now(); // the clock stops now, not when the questions below are answered
    const mins = Math.round((at - r.start) / 60000);
    const finish = (override?: number) => {
      const done = (mark: string) => void this.stopTimer({ mins: override, at, mark }).then(() => this.offerBack(r));
      if (withNote) {
        new PromptModal(this.app, "What did you do? (a few words)", (note) => void this.stopTimer({ note, mins: override, at }).then(() => this.offerBack(r))).open();
        return;
      }
      this.askOutcome(r, done);
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => {
        if (picked === null) void this.discard();
        else finish(picked);
      }).open();
      return;
    }
    finish();
  }

  /** One honest tap after a session you promised: did you do it? Skipped for interruptions and sessions with no promise. */
  private askOutcome(r: Timer, then: (mark: string) => void): void {
    const promise = r.intent || r.label;
    if (!promise || r.activity === "interrupt" || r.kind === "meeting") {
      then("");
      return;
    }
    new OutcomeModal(this.app, r.intent ? `🎯 ${r.intent}` : promise, then).open();
  }

  /** After an interruption is stopped: one tap to go back to the paused task. */
  private offerBack(r: Timer): void {
    const back = r.back;
    if (!back) return;
    const yes = `Back to: ${back.title} (timer restarts)`;
    new PickModal<string>(this.app, [yes, "No, leave the timer stopped"], (x) => x, "Interruption logged. Go back?", (pick) => {
      if (pick === yes) void this.resumeBack(back);
    }).open();
  }

  async resumeBack(back: Back): Promise<void> {
    const f = this.file(back.path);
    if (!f) {
      new Notice(`Could not find "${back.title}" any more.`);
      return;
    }
    await this.openFile(f);
    await this.startTimer(f, "work", { activity: back.activity, label: back.label, intent: back.intent ?? "" });
  }

  async goBack(): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    if (!r?.back) {
      new Notice("Nothing was paused by an interruption. To pick any task: Menu → R.");
      return;
    }
    const back = r.back;
    await this.stopTimer({});
    await this.resumeBack(back);
  }

  /**
   * Menu → I: a call, a message, someone at your desk or an urgent task. Deal with it now (what you were doing is
   * set aside and offered back afterwards), log one that already happened, or just note it for later.
   */
  interrupted(): void {
    const r = this.running;
    const choices: { label: string; run: () => void }[] = [
      ...INTERRUPT_TYPES.map((type) => ({ label: type, run: () => void this.interruptNow(type) })),
      { label: "🔥 An urgent task", run: () => this.urgentTask() },
      { label: "⏪ It is already over: log it", run: () => this.logPastInterruption() },
      { label: "📥 Remember it for later", run: () => this.captureInbox() },
    ];
    new PickModal(this.app, choices, (c) => c.label, r ? `What came up? ("${r.title}" will wait)` : "What came up?", (c) => c.run()).open();
  }

  /** Times the interruption from this moment; what was running is logged up to now and offered back when you stop. */
  async interruptNow(type: string, at = Date.now()): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    const back = r ? backOf(r) : null;
    if (r) await this.stopTimer({ at, quiet: true });
    const daily = await this.ensureDaily(ymd(new Date(at)));
    await this.setRunning({ path: daily.path, title: "Interruption", start: at, kind: "work", activity: "interrupt", label: type, back });
    new Notice(`⚡ ${type}: the clock is running.${back ? `\n"${back.title}" is waiting. Press Stop when you are done to go back.` : "\nPress Stop when you are done."}`, 9000);
    new PromptModal(this.app, `${type}: who, or what about? (you can skip)`, (v) => {
      if (v) void this.setActivity("interrupt", `${type} · ${v}`, at);
    }, true).open();
  }

  /** Switch to another task right now; stopping it later offers to go back to what you were doing. */
  urgentTask(): void {
    const NEW = "➕ New task (type a name)";
    const current = this.running?.path;
    const tasks = this.openTasks().filter((f) => f.path !== current);
    new PickModal<TFile | string>(this.app, [NEW, ...tasks], (x) => (typeof x === "string" ? x : x.basename), "Switch to which task?", (pick) => {
      if (typeof pick !== "string") {
        void this.switchTo(pick);
        return;
      }
      new PromptModal(this.app, "Urgent task (start with a verb)", (raw) => {
        const name = safeName(raw);
        if (!name) return;
        this.pickProject("Which project?", [NONE], (p) => {
          void (async () => {
            await this.loadRunning();
            const back = this.running ? backOf(this.running) : null;
            await this.createTask(name, p === NONE ? null : p, { back });
          })();
        });
      }).open();
    }).open();
  }

  private async switchTo(file: TFile): Promise<void> {
    await this.loadRunning();
    const back = this.running ? backOf(this.running) : null;
    await this.openFile(file);
    this.beginTask(file, { back });
  }

  /** A call or chat that is already over: pick what and how long; it is logged ending now and taken out of the running timer. */
  logPastInterruption(): void {
    new PickModal<string>(this.app, [...INTERRUPT_TYPES], (x) => x, "What was it?", (type) => {
      new PickModal<number>(this.app, [5, 10, 15, 20, 30, 45, 60, 90], (m) => fmtDur(m), `How long did it take? (${type}, ending now)`, (mins) => {
        new PromptModal(this.app, `${type}: who or what about? (optional)`, (text) => void this.logPast(type, mins, text), true).open();
      }).open();
    }).open();
  }

  async logPast(type: string, mins: number, text: string): Promise<void> {
    await this.loadRunning();
    const now = Date.now();
    const start = now - mins * 60000;
    const r = this.running;
    let skipped = "";
    const resumed: Timer | null = r ? { ...r, start: now } : null;
    if (r && resumed) {
      // the running timer was not really on its task during the interruption: log it up to where the interruption began
      await this.setRunning(resumed, this.paused, this.pin, "keep");
      const before = r.start < start ? toMins(start - r.start) : 0;
      if (before > this.store.settings.capMins) skipped = `\nThe timer on "${r.title}" had run ${fmtDur(before)} before that, which was not logged. Use Menu → L if it was real.`;
      else if (before >= 1) await this.logSession(r, before, "", true, "", true);
      if (before < 1 || skipped) await this.safeLines("log past", () => this.clearRunningLines(r));
    }
    const daily = await this.ensureDaily(ymd(new Date(start)));
    const label = text ? `${type} · ${text}` : type;
    await this.logSession({ path: daily.path, title: "Interruption", start, kind: "work", activity: "interrupt", label }, mins, "", false);
    if (resumed) await this.safeLines("log past", () => this.writeRunningLines(resumed)); // after the interruption, in time order
    if (r) new Notice(`▶ Still timing "${r.title}" from now.${skipped}`, skipped ? 15000 : 6000);
  }

  // ---------- jot: a time-stamped line while working ----------

  /** Menu → J: a diary line with the time, e.g. "3:00 ate lunch". The timer is not touched. */
  /**
   * Ctrl+Shift+J: "3:00 ate lunch" + which note (any note) + where to write. The note and the write-to choice are
   * remembered until changed. Before a note was ever picked, the note being timed is suggested.
   */
  jot(): void {
    const s = this.store.settings;
    const remembered = s.jotTask === null ? (this.running && !this.isDaily(this.running.path) ? this.running.path : "") : s.jotTask;
    const f = remembered ? this.file(remembered) : null;
    new JotModal(
      this.app,
      { task: f?.path ?? "", taskLabel: f?.basename ?? "", writeTo: s.jotWriteTo },
      (v) => void this.addJot(v),
      (q) => this.taskSuggestions(q),
    ).open();
  }

  async addJot(v: JotValues): Promise<void> {
    const s = this.store.settings;
    s.jotTask = v.task;
    s.jotWriteTo = v.writeTo;
    await this.save();
    const now = new Date();
    const parsed = leadingTime(oneLine(v.text), now);
    const clean = parsed.rest;
    if (!clean) return;
    await this.loadRunning();
    const r = this.running;
    // the time picker wins over a time typed at the start of the text; neither = now
    const picked = /^\d\d:\d\d$/.test(v.time) ? v.time : null;
    const time = picked ?? parsed.time ?? hhmm(now);
    const tags = tagList(v.tags);
    const tail = tags ? ` ${tags}` : "";
    const daily = await this.ensureDaily(ymd(now));
    const target = v.task ? this.file(v.task) : null;
    const task = target && target.extension === "md" && target.path !== daily.path && !this.isDaily(target.path) ? target : null;
    const into = r && task && r.path === task.path && !picked && !parsed.time ? ` (${fmtDur(Math.max(0, Math.round((now.getTime() - r.start) / 60000)))} in)` : "";
    // no note picked: today only. A note picked: where "Write to" says (both, the note only, or today only)
    const toTask = task !== null && v.writeTo !== "daily";
    const toDaily = task === null || v.writeTo !== "task";
    // Default: under the time log, so timed sessions, interruptions and these lines read as one timeline.
    // A Quick Log line has no [mins::], so it never changes the totals.
    const inLog = s.quickUnder === "log";
    const heading = inLog ? this.logH() : this.notesH();
    const taskLine = inLog
      ? `- ${ymd(now)} ${time} ${QUICK_MARK} ${clean}${into}${tail}`
      : `- ${ymd(now)} ${time}${into} · ${clean}${tail}`;
    const dailyLine = inLog
      ? `- ${time} ${QUICK_MARK} ${task ? `[[${task.basename}]] — ` : ""}${clean}${tail}`
      : `- ${time}${task ? ` · [[${task.basename}]]` : ""} · ${clean}${tail}`;
    try {
      const top = s.newestFirst;
      if (task && toTask) await this.edit(task, (c) => insertUnderHeading(c, heading, taskLine, top));
      if (toDaily) await this.edit(daily, (c) => insertUnderHeading(c, heading, dailyLine, top));
    } catch (e) {
      console.error("Work OS Logger: jot", e);
      new Notice("Could not write the note. Nothing was saved. Try again.", 10000);
      return;
    }
    const taskName = task && toTask ? `"${task.basename}"` : "";
    const where = taskName && toDaily ? `${taskName} and today’s note` : taskName || "today’s note";
    this.noticeOpening(`📝 ${time} logged in ${where}${tags ? ` · ${tags}` : ""}.${r ? `
▶ Still timing "${r.title}".` : ""}`, task && toTask ? task : daily, null, 6000);
  }

  // ---------- pause ----------

  /** Menu → C: pause what is running (its time so far is logged), or continue the paused one. */
  async pauseOrContinue(): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    if (r) return this.pause(r);
    if (this.paused) return this.continuePaused();
    new Notice("Nothing to pause. Start a timer first (Menu → S, T or R).");
  }

  private async pause(r: Timer): Promise<void> {
    const at = Date.now();
    const mins = Math.round((at - r.start) / 60000);
    const park = async (logMins: number | null) => {
      if (logMins === null) await this.setRunning(null);
      else await this.stopTimer({ mins: logMins, at, quiet: true });
      await this.setRunning(null, { ...r, start: at });
      new Notice(`⏸ Paused: ${r.title}${logMins ? ` · ${fmtDur(logMins)} logged` : ""}.\nMenu → C (or the pause button) continues it.`, 8000);
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => void park(picked)).open();
      return;
    }
    await park(toMins(at - r.start) || null);
  }

  async continuePaused(): Promise<void> {
    const p = this.paused;
    if (!p) return;
    const f = this.file(p.path);
    if (!f) {
      await this.setRunning(this.running, null);
      new Notice(`Could not find "${p.title}" any more, so the pause was cleared.`);
      return;
    }
    if (!this.isDaily(f.path)) await this.openFile(f);
    await this.startTimer(f, p.kind, { activity: p.activity, label: p.label, back: p.back ?? null, intent: p.intent ?? "" });
  }

  async discard(): Promise<void> {
    await this.setRunning(null);
    new Notice("Timer cleared. Nothing logged.");
  }

  async stopTimer(opts: { note?: string; mins?: number; quiet?: boolean; at?: number; mark?: string } = {}): Promise<void> {
    const r = this.running;
    if (!r) return;
    const end = opts.at ?? Date.now();
    const mins = opts.mins ?? toMins(end - r.start);
    await this.setRunning(null, this.paused, this.pin, "keep"); // cleared first, so a double tap cannot log twice
    if (mins < 1) {
      await this.safeLines("stop", () => this.clearRunningLines(r));
      if (!opts.quiet) new Notice("Less than 15 seconds. Nothing logged.");
      return;
    }
    this.reward(await this.logSession(r, mins, opts.note ?? "", !!opts.quiet, opts.mark ?? "", true));
  }

  /** Menu → E: log the step that just ended, keep the clock going, ask what comes next. */
  async stepDone(): Promise<void> {
    await this.loadRunning();
    const r = this.running;
    if (!r) {
      const f = this.pinnedFile() ?? this.app.workspace.getActiveFile();
      if (!f) {
        new Notice("No timer is running and no note is open. Open your task (Menu → R) or make one (Menu → T).", 9000);
        return;
      }
      this.beginTask(f);
      return;
    }
    const endAt = Date.now();
    const logged = await this.nextStep(r, endAt);
    if (logged) this.askActivity(`Step logged. What are you doing next on "${r.title}"?`);
  }

  /** Logs the running step up to endAt and keeps timing the same note from endAt. Returns false if nothing changed. */
  async nextStep(r: Timer, endAt: number): Promise<boolean> {
    await this.loadRunning();
    const cur = this.running;
    if (!cur || cur.path !== r.path || cur.start !== r.start) {
      new Notice("The timer was changed meanwhile (maybe on your other device). Nothing logged.");
      return false;
    }
    const mins = toMins(endAt - r.start);
    if (mins < 1) {
      new Notice("Less than 15 seconds since this step started, so nothing was logged. The timer keeps going.", 8000);
      return false;
    }
    const s = this.store.settings;
    const doLog = async (m: number | null) => {
      const next: Timer = { ...r, start: endAt, label: "" };
      await this.setRunning(next, this.paused, this.pin, "keep"); // first, so a double tap cannot log twice
      // the finished step takes the running line's place; the next step gets a fresh line after it
      if (m !== null && (await this.logSession({ ...r, start: endAt - m * 60000 }, m, "", false, "", true)) && s.celebrate) {
        // A question comes next, so only a small blossom on the timer: no card over it.
        const at = this.bannerEl?.getBoundingClientRect();
        if (at) blossom(activeDocument, new DOMRect(at.left, at.top, 32, at.height));
      }
      await this.safeLines("next step", () => this.writeRunningLines(next));
    };
    if (mins > this.store.settings.capMins) {
      new ForgotModal(this.app, r.title, mins, (picked) => void doLog(picked).then(() => this.askActivity("What are you doing next?"))).open();
      return false;
    }
    await doLog(mins);
    return true;
  }

  // ---------- the Log panel ----------

  /** L, the bottom bar and the clock button: the same Session screen. While timing it edits and stops the timer. */
  openQuickLog(): void {
    if (this.running) {
      new SessionModal(this.app, this.sessionState(null, true), (v) => void this.submitSession(v, true, null), () => void this.openMenu()).open();
      return;
    }
    const active = this.app.workspace.getActiveFile();
    this.beginTask(this.pinnedFile() ?? (active && this.fm(active).type === "task" ? active : null));
  }

  /** A Time Log line was typed or corrected by hand: bring the note's totals in line (writes only if they differ). */
  private async syncTotals(file: TFile): Promise<void> {
    const fm = this.fm(file);
    if (fm.type === "task") {
      const spent = sumTimeLog(await this.app.vault.cachedRead(file), this.logHeadings());
      if (Number(fm.actual_mins) !== spent) {
        await this.app.fileManager.processFrontMatter(file, (m) => {
          m.actual_mins = spent;
        });
      }
    } else if (this.isDaily(file.path)) {
      await this.stampDaily(file);
    }
  }

  /** Keeps the day's totals as properties on the daily note, so Obsidian's own table views can show them. */
  private async stampDaily(daily: TFile): Promise<void> {
    const st = parseDaily(await this.app.vault.read(daily), new Set(this.projects()), this.logHeadings());
    const fm = this.fm(daily);
    if (Number(fm.mins_logged) !== st.total || Number(fm.sessions) !== st.sessions) {
      await this.app.fileManager.processFrontMatter(daily, (m) => {
        m.mins_logged = st.total;
        m.sessions = st.sessions;
      });
    }
    this.dayCache.delete(daily.path);
  }

  /** With replaceRunning, the finished line takes the place of the timer's running line (added at start). */
  private reward(c: Cheer | null): void {
    if (c && this.store.settings.celebrate) cheer(activeDocument, null, c);
  }

  /** Returns the card for a session worth one: not an interruption, not one you called distracted, not a silent save. */
  private async logSession(r: Timer, mins: number, rawNote: string, quiet: boolean, mark = "", replaceRunning = false): Promise<Cheer | null> {
    const start = new Date(r.start);
    const end = new Date(r.start + mins * 60000);
    const date = ymd(start);
    const range = `${hhmm(start)}-${hhmm(end)}`;
    const note = rawNote.replace(/\s+/g, " ").trim();

    const file = this.file(r.path);
    const timedDaily = this.isDaily(r.path);
    const project = file && !timedDaily ? this.projectOf(file) : null;
    const k = kindOf(r.activity ?? (r.kind === "meeting" ? "meeting" : "work"));
    const title = timedDaily ? (k.id === "interrupt" ? "Interruption" : "General work") : file ? file.basename : r.title;
    const what = [r.label ?? "", note].filter(Boolean).join(" — ");
    const detail = withIntent(what, r.intent);
    const tail = mark ? ` ${mark}` : ""; // ✅ 🟡 😵: how the promised session went
    const taskLine = `- ${date} ${range} [mins:: ${mins}] ${k.emoji}${detail ? " " + detail : ""}${tail}`;
    const links = timedDaily ? title : `[[${title}]]${project && project !== title ? ` · [[${project}]]` : ""}`;
    const dailyLine = `- ${range} [mins:: ${mins}] ${k.emoji} ${links}${detail ? " — " + detail : ""}${tail}`;
    const s = this.store;
    // a session on a task note goes where "Log to" says; one on the daily note itself (general work, interruptions) always goes there
    const isTask = !!file && !timedDaily;
    const toTask = isTask && s.settings.logTo !== "daily";
    const toDaily = !isTask || s.settings.logTo !== "task";
    const taskPath = file && toTask ? file.path : null;

    const before = await this.loadDays();
    let dailyAt = this.dailyPath(date);
    const put = (line: string) => (c: string) =>
      replaceRunning ? upsertRunningLine(c, this.logH(), line, s.settings.newestFirst) : insertUnderHeading(c, this.logH(), line, s.settings.newestFirst);
    try {
      if (file && taskPath) {
        await this.edit(file, put(taskLine));
        const spent = sumTimeLog(await this.app.vault.read(file), this.logHeadings()); // always the total of the lines, so hand edits are respected
        await this.app.fileManager.processFrontMatter(file, (m) => {
          m.actual_mins = spent;
          m.last_worked = date;
        });
      }
      if (toDaily) {
        const daily = await this.ensureDaily(date);
        dailyAt = daily.path;
        await this.edit(daily, put(dailyLine));
        await this.stampDaily(daily);
      }
      if (replaceRunning) await this.clearRunningLines(r); // a leftover where "Log to" no longer writes
    } catch (e) {
      console.error("Work OS Logger: writing log", e);
      new Notice("Logger: could not write the time into a note. Nothing was counted. Try again.", 10000);
      return null;
    }
    s.lastLog = { date, mins, title, taskPath, taskLine, dailyPath: dailyAt, dailyLine: toDaily ? dailyLine : "" };
    await this.save();
    const days = await this.refreshAll();
    if (quiet) return null;

    const goal = s.settings.dailyGoalMins;
    const dayBefore = before[date]?.total ?? 0;
    const dayNow = days[date]?.total ?? 0;
    const st = streak(days, this.today(), s.settings.skipWeekends);
    const reached = dayBefore < goal && dayNow >= goal;
    const sofar = `${fmtDur(dayNow)} of ${fmtDur(goal)} today · 🔥 ${st}-day streak`;
    const card: Cheer | null = k.id === "interrupt" || mark === "😵" ? null : {
      head: reached ? "Daily goal reached!" : `${fmtDur(mins)} ${k.id === "work" || k.id === "learn" ? "focused" : "logged"}`,
      what: `${reached ? `${fmtDur(mins)} · ` : ""}${r.label || asWords(title)}`, note: sofar, from: goal > 0 ? dayBefore / goal : 0, to: goal > 0 ? dayNow / goal : 1, big: reached,
    };
    const lines = [`✔ ${fmtDur(mins)} · ${k.emoji} ${what || k.label} · ${title}${tail}`];
    // The card says how far the day got, so the message doesn't say it twice.
    if (!card || !s.settings.celebrate) {
      lines.push(sofar);
      if (reached) lines.push("🎯 Daily goal reached!");
    }
    const lvBefore = level(totalAll(before)).level;
    const lvNow = level(totalAll(days)).level;
    if (lvNow > lvBefore) lines.push(`⬆ Level ${lvNow}!`);
    if (mark) {
      const daily = this.file(dailyAt);
      const c = daily ? countOutcomes(await this.app.vault.read(daily), this.logHeadings()) : {};
      lines.push(`Promises today: ✅ ${c["✅"] ?? 0} · 🟡 ${c["🟡"] ?? 0} · 😵 ${c["😵"] ?? 0}`);
      if (mark === "😵") lines.push("That's fine. Next time pick a shorter focus time, and park other thoughts with Menu → I.");
    }
    lines.push(
      taskPath && toDaily ? `Written at the bottom of "${title}" (Time Log) and in today's note.`
        : taskPath ? `Written at the bottom of "${title}" only (Log to: task note only).`
          : isTask ? "Written in today's note only (Log to: daily note only)." : "Written in today's note (Time Log).",
    );
    if (file && taskPath) this.noticeOpening(lines.join("\n"), file, taskLine);
    else this.noticeOpening(lines.join("\n"), await this.ensureDaily(date), dailyLine);
    return card;
  }

  async undoLast(): Promise<void> {
    const l = this.store.lastLog;
    if (!l) {
      new Notice("Nothing to undo on this device.");
      return;
    }
    const task = l.taskPath ? this.file(l.taskPath) : null;
    if (task) {
      await this.edit(task, (c) => removeExactLine(c, l.taskLine, true));
      const spent = sumTimeLog(await this.app.vault.read(task), this.logHeadings());
      await this.app.fileManager.processFrontMatter(task, (m) => {
        m.actual_mins = spent;
      });
    }
    const daily = l.dailyLine ? this.file(l.dailyPath) : null;
    if (daily) {
      await this.edit(daily, (c) => removeExactLine(c, l.dailyLine, true));
      await this.stampDaily(daily);
    }
    this.store.lastLog = null;
    await this.save();
    await this.refreshAll();
    new Notice(`↩ Removed: ${fmtDur(l.mins)} on ${l.title}`);
  }

  // ---------- pinned task and where to log ----------

  /** The pinned task's note, if it still exists. */
  private pinnedFile(): TFile | null {
    return this.pin ? this.file(this.pin.path) : null;
  }

  private prioEmoji(f: TFile): string {
    const p = PRIORITIES.find((x) => x.id === parsePriority(this.fm(f).priority));
    return p ? `${p.emoji} ` : "";
  }

  /** Menu → Q: priority, then date, for the timed, pinned or open task (or one picked from the list). */
  setDatePriority(): void {
    const isTask = (f: TFile | null): f is TFile => !!f && this.fm(f).type === "task";
    const timed = this.running ? this.file(this.running.path) : null;
    const pick = [timed, this.pinnedFile(), this.app.workspace.getActiveFile()].find(isTask);
    if (pick) {
      this.askDatePriority(pick);
      return;
    }
    const tasks = this.openTasks();
    if (tasks.length === 0) {
      new Notice("No open task notes. Menu → T makes one.");
      return;
    }
    new PickModal<TFile>(this.app, tasks, (f) => `${this.prioEmoji(f)}${f.basename}`, "Set date & priority for which task?", (f) => this.askDatePriority(f)).open();
  }

  askDatePriority(file: TFile): void {
    const fm = this.fm(file);
    const curP = parsePriority(fm.priority);
    const curD = fm.due ? String(fm.due).slice(0, 10) : "";
    type P = { label: string; value: PriorityId | null | "keep" };
    const prios: P[] = [
      ...PRIORITIES.map((p) => ({ label: `${p.emoji} ${p.label}${curP === p.id ? " (now)" : ""}`, value: p.id })),
      { label: "No priority", value: null },
      { label: `Keep as is${curP ? ` (${curP})` : ""}`, value: "keep" },
    ];
    new PickModal<P>(this.app, prios, (x) => x.label, `"${file.basename}": priority?`, (p) => {
      const today = this.today();
      type D = { label: string; value: string | null | "keep" | "type" };
      const dates: D[] = [
        { label: `Today (${today})`, value: today },
        { label: `Tomorrow (${addDays(today, 1)})`, value: addDays(today, 1) },
        { label: `Friday (${nextWeekday(today, 5)})`, value: nextWeekday(today, 5) },
        { label: `Next Monday (${nextWeekday(addDays(today, 1), 1)})`, value: nextWeekday(addDays(today, 1), 1) },
        { label: `In a week (${addDays(today, 7)})`, value: addDays(today, 7) },
        { label: "Type a date…", value: "type" },
        { label: "No date", value: null },
        { label: `Keep as is${curD ? ` (${curD})` : ""}`, value: "keep" },
      ];
      new PickModal<D>(this.app, dates, (x) => x.label, `"${file.basename}": date?`, (d) => {
        if (d.value !== "type") {
          void this.writeDatePriority(file, p.value, d.value);
          return;
        }
        new PromptModal(this.app, "Date: 2026-12-01, today, tomorrow or +3 (days from today)", (raw) => {
          const date = parseDateInput(raw, today);
          if (date) void this.writeDatePriority(file, p.value, date);
          else new Notice(`"${raw}" is not a date I understand. Nothing was changed.`);
        }).open();
      }).open();
    }).open();
  }

  private async writeDatePriority(file: TFile, priority: PriorityId | null | "keep", due: string | null | "keep"): Promise<void> {
    await this.app.fileManager.processFrontMatter(file, (m) => {
      if (priority !== "keep") m.priority = priority ?? "";
      if (due !== "keep") m.due = due ?? "";
    });
    const p = PRIORITIES.find((x) => x.id === priority);
    const parts = [priority === "keep" ? "" : p ? `${p.emoji} ${p.label}` : "no priority", due === "keep" ? "" : due ? `📅 ${due}` : "no date"].filter(Boolean);
    new Notice(`${file.basename}: ${parts.join(" · ") || "unchanged"}`);
    this.scheduleListRefresh();
  }

  // ---------- tasks ----------

  /** Menu → T: one small screen. The "Add to" note and the task-note choice are remembered until changed. */
  newTask(): void {
    const s = this.store.settings;
    const dest = s.addTo ? this.file(s.addTo) : null;
    new AddTaskModal(
      this.app,
      { addTo: dest?.path ?? "", addToLabel: dest?.basename ?? "", makeNote: s.makeTaskNote, running: !!this.running },
      (v) => void this.addTask(v),
      (q) => this.taskSuggestions(q),
    ).open();
  }

  /** Where a checkbox goes inside the chosen note: under "Next (this week)" or "Tasks" if it has one, else a new "## Tasks" at the end. */
  private listHeading(content: string): string {
    const lines = content.split("\n").map((l) => l.trim());
    return ["## Next (this week)", "## Tasks"].find((h) => lines.includes(h)) ?? "## Tasks";
  }

  /**
   * Adds the task as a checkbox to the chosen note (any note, any folder). With "task note", also makes a note from the
   * Task Note template next to it (Tasks list → Task Notes folder, project home → the project's Tasks folder, any other
   * note → the same folder) and the checkbox links to it. Never stops a running timer by itself.
   */
  async addTask(v: AddTaskValues): Promise<void> {
    const s = this.store.settings;
    s.addTo = v.addTo;
    s.makeTaskNote = v.makeNote;
    await this.save();
    const name = safeName(v.name).slice(0, 120);
    if (!name) return;
    const list = (v.addTo ? this.file(v.addTo) : null) ?? this.file(F.tasksFile) ?? (await this.createNote(F.tasksFile, STARTER.tasksFile));
    const project = this.projectOf(list);
    const projectHome = project ? `${pre(F.projects)}${project}/${project}.md` : "";

    let taskFile: TFile | null = null;
    let box = `- [ ] ${name}`;
    if (v.makeNote) {
      const parent = list.parent && !list.parent.isRoot() ? list.parent.path : "";
      const folder = list.path === F.tasksFile ? F.looseTasks : list.path === projectHome ? `${pre(F.projects)}${project}/Tasks` : parent;
      // the file name has no spaces (Call_the_supplier.md); the heading inside keeps the words as typed
      let fileName = fileSlug(name);
      // two notes with the same name would make [[links]] ambiguous: add where it belongs to the name
      if (!this.file(inFolder(folder, `${fileName}.md`)) && this.app.vault.getMarkdownFiles().some((f) => f.basename === fileName)) {
        fileName = `${fileName}_${fileSlug(project ?? list.basename)}`;
      }
      taskFile = await this.createNote(inFolder(folder, `${fileName}.md`), fill(await this.tpl("Task Note"), { title: name, date: this.today(), project: project ?? NONE, asked: "" }));
      box = `- [ ] [[${fileName}]]`;
    }
    await this.edit(list, (c) => (c.includes(box) ? c : insertUnderHeading(c, this.listHeading(c), box)));
    this.scheduleListRefresh();

    if (v.start) {
      await this.loadRunning();
      const back = this.running ? backOf(this.running) : null;
      if (taskFile) await this.openFile(taskFile);
      this.beginTask(taskFile ?? list, { back, text: taskFile ? "" : name });
      return;
    }
    this.noticeOpening(`📝 Added to "${list.basename}": ${name}${this.running ? `\n▶ Still timing "${this.running.title}".` : ""}`, taskFile ?? list, taskFile ? null : box, 7000);
  }

  async createTask(rawName: string, project: string | null, opts: TaskOpts = {}): Promise<TFile> {
    const { start = true, open = true, asked = "" } = opts;
    const date = this.today();
    const folder = project ? `${pre(F.projects)}${project}/Tasks` : F.looseTasks;
    // the file name has no spaces (Call_the_supplier.md); the heading inside keeps the words as typed
    let name = fileSlug(rawName);
    // Two notes with the same name would make [[links]] ambiguous: add the project to the name.
    if (!this.file(`${folder}/${name}.md`) && this.app.vault.getMarkdownFiles().some((f) => f.basename === name)) {
      name = `${name}_${fileSlug(project ?? "general")}`;
    }
    const path = `${folder}/${name}.md`;
    const isNew = !this.file(path);
    const file = await this.createNote(path, fill(await this.tpl("Task Note"), { title: rawName, date, project: project ?? NONE, asked }));
    if (isNew) {
      const box = `- [ ] [[${name}]]`;
      const home = project ? this.file(`${pre(F.projects)}${project}/${project}.md`) : null;
      const list = home ?? this.file(F.tasksFile);
      if (list) await this.edit(list, (c) => insertUnderHeading(c, home ? "## Tasks" : "## Next (this week)", box));
    }
    if (open) await this.openFile(file);
    if (start) this.beginTask(file, { back: opts.back ?? null });
    else this.noticeOpening(`📝 Task added for later: ${name}${this.running ? `\nStill timing "${this.running.title}".` : ""}`, file, null, 7000);
    return file;
  }

  openTasks(): TFile[] {
    const key = (f: TFile) => String(this.fm(f).last_worked ?? this.fm(f).created ?? "");
    return this.app.vault
      .getMarkdownFiles()
      .filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).type === "task" && this.fm(f).status !== "done")
      .sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
  }

  resumeTask(): void {
    const tasks = this.openTasks();
    if (tasks.length === 0) {
      new Notice("No open tasks. Open the menu and press T to make one.");
      return;
    }
    const label = (f: TFile) => {
      const spent = Number(this.fm(f).actual_mins) || 0;
      const due = this.fm(f).due ? ` · 📅 ${String(this.fm(f).due).slice(0, 10)}` : "";
      return `${this.prioEmoji(f)}${f.basename} · ${this.projectOf(f) ?? NONE}${due}${spent ? ` · ${fmtDur(spent)} so far` : ""}`;
    };
    new PickModal<TFile>(this.app, tasks, label, "Resume which task?", (f) => {
      void (async () => {
        await this.openFile(f);
        this.beginTask(f);
      })();
    }).open();
  }

  async finishTask(): Promise<void> {
    const file = this.app.workspace.getActiveFile();
    if (!file || this.fm(file).type !== "task") {
      new Notice("Open the task note you finished first (Menu → R lists your open tasks).");
      return;
    }
    await this.finishTaskFile(file);
  }

  /** `at` is the tick you made, where the petals start. */
  async finishTaskFile(file: TFile, at: DOMRect | null = null, flower = this.store.settings.celebrate): Promise<void> {
    if (this.running?.path === file.path) await this.stopTimer({ quiet: true });
    if (this.pin?.path === file.path) {
      await this.setRunning(this.running, this.paused, null);
      new Notice(`📌 Pin cleared: "${file.basename}" is finished.`);
    }
    const date = this.today();
    await this.app.fileManager.processFrontMatter(file, (m) => {
      m.status = "done";
      m.done = date;
    });
    const name = file.basename;
    // the task can have been added to any note: tick its box wherever it is
    const box = `- [ ] [[${name}]]`;
    const re = new RegExp(`^(\\s*)- \\[ \\] \\[\\[${escapeRe(name)}\\]\\].*$`, "m");
    for (const list of this.app.vault.getMarkdownFiles()) {
      if (list.path === file.path || list.path.startsWith(F.templates + "/")) continue;
      if (!(await this.app.vault.cachedRead(list)).includes(box)) continue;
      await this.edit(list, (c) => c.replace(re, `$1- [x] [[${name}]] ✅ ${date}`));
    }
    const days = await this.refreshAll();
    const ws = weekStart(date);
    let weekDone = 0;
    for (const [d, v] of Object.entries(days)) if (d >= ws) weekDone += v.done.length;
    if (!days[date]?.done.includes(name)) weekDone += 1; // the property index can lag a moment behind the edit
    const week = `${weekDone} task${weekDone === 1 ? "" : "s"} finished this week`;
    if (flower) cheer(activeDocument, at, this.finishCheer(file, week));
    new Notice(`✅ Finished: ${name}\n${flower ? "" : `${week}.\n`}Last step: fill "Explain it" (5 short lines).`, 8000);
  }

  /** The petals are the project's finished tasks. A task with no project, or alone in it, is a whole flower. */
  private finishCheer(file: TFile, week: string): Cheer {
    const project = this.projectOf(file);
    const all = project === null ? [] : this.app.vault.getMarkdownFiles().filter((f) => !f.path.startsWith(F.templates + "/") && this.fm(f).type === "task" && this.projectOf(f) === project);
    if (all.length < 2) return { head: "Task finished", what: asWords(file.basename), note: week, from: 0, to: 1, big: false };
    const done = all.filter((f) => f.path === file.path || this.fm(f).status === "done").length;
    const last = done === all.length;
    return {
      head: last ? `All ${done} tasks done!` : `${done} of ${all.length} done`,
      what: asWords(file.basename), note: `${asWords(project ?? "")} · ${week}`, from: (done - 1) / all.length, to: done / all.length, big: last,
    };
  }

  // ---------- meetings ----------

  startMeeting(): void {
    const series = [...this.store.settings.meetingSeries, OTHER];
    new PickModal<string>(this.app, series, (x) => x, "Which meeting?", (pick) => {
      if (pick === OTHER) new PromptModal(this.app, "Meeting name", (v) => void this.createMeeting(safeName(v))).open();
      else void this.createMeeting(pick);
    }).open();
  }

  async createMeeting(series: string): Promise<void> {
    if (!series) return;
    const date = this.today();
    const title = `${date} ${series}`;
    const fileName = `${date}_${fileSlug(series)}`;
    const path = `${pre(F.meetings)}${fileName}.md`;
    let previous = "none (first one)";
    let carryover = "- none";
    const folder = this.app.vault.getAbstractFileByPath(F.meetings);
    if (folder instanceof TFolder && !this.file(path)) {
      const prev = folder.children
        .filter((c): c is TFile => c instanceof TFile && (c.basename.endsWith(`_${fileSlug(series)}`) || c.basename.endsWith(` ${series}`)) && c.basename.slice(0, 10) < date)
        .sort((a, b) => (a.basename < b.basename ? 1 : -1))[0];
      if (prev) {
        previous = `[[${prev.basename}]]`;
        const open = (await this.app.vault.read(prev)).split("\n").filter((l) => /^\s*- \[ \] \S/.test(l));
        if (open.length) carryover = open.map((l) => l.trim()).join("\n");
      }
    }
    const file = await this.createNote(path, fill(await this.tpl("Meeting"), { title, date, series, previous, carryover }));
    await this.openFile(file);
    await this.startTimer(file, "meeting");
  }

  // ---------- projects ----------

  newProject(): void {
    new PromptModal(this.app, "New project name", (raw) => void this.createProject(raw)).open();
  }

  async createProject(raw: string, opts: { open?: boolean } = {}): Promise<string | null> {
    // folder and file names have no spaces (Team_Offsite/Team_Offsite.md); the headings keep the words as typed
    const title = safeName(raw);
    const name = fileSlug(raw);
    if (!name) return null;
    const base = `${pre(F.projects)}${name}`;
    const vars = { title, project: name, date: this.today() };
    await this.ensureFolder(`${base}/Tasks`);
    const home = await this.createNote(`${base}/${name}.md`, fill(await this.tpl("Project"), vars));
    for (const part of PROJECT_PARTS) {
      await this.createNote(`${base}/${name}_${part}.md`, fill(await this.tpl(`Project ${part}`), vars));
    }
    const index = this.file(F.projectsIndex);
    if (index) {
      const link = `- [[${name}]]`;
      await this.edit(index, (c) => (c.includes(link) ? c : insertUnderHeading(c, "## Active", link)));
    }
    if (opts.open !== false) await this.openFile(home);
    new Notice(`Project "${name}" created with Info, Learning Notes, Explain It and Tasks.`);
    return name;
  }

  async captureClipboard(): Promise<void> {
    let text = "";
    try {
      text = (await navigator.clipboard.readText()).trim();
    } catch {
      /* no clipboard access */
    }
    if (!text) {
      new Notice("Nothing copied (or Obsidian cannot read the clipboard). Copy the message or answer first.");
      return;
    }
    const sources = ["Message or chat", "AI answer (check before trusting)", "Email", "Document or web page", "Meeting", "Other"];
    new PickModal<string>(this.app, sources, (x) => x, "Where is this from?", (src) => void this.placeCaptured(text, src.replace(/ \(.*\)$/, ""))).open();
  }

  /** Full text goes to the project's Info & Messages; the open task gets a one-line link to it. */
  async placeCaptured(text: string, source: string): Promise<void> {
    const active = this.app.workspace.getActiveFile();
    const task = active && this.fm(active).type === "task" ? active : null;
    const here = active ? this.projectOf(active) : null;
    if (task) {
      await this.appendToTask(task, text, source);
      return;
    }
    if (here && this.projects().includes(here)) {
      await this.appendInfo(here, text, false, source, null);
      return;
    }
    this.pickProject("Save the copied text where?", [TO_INBOX], (p) => {
      if (p === TO_INBOX) void this.addToInbox(`${source}: ${text}`);
      else void this.appendInfo(p, text, false, source, null);
    });
  }

  private stamp(): string {
    const now = new Date();
    return `${ymd(now)} ${hhmm(now)}`;
  }

  async appendInfo(project: string, text: string, quiet = false, source = "", task: TFile | null = null): Promise<void> {
    const old = this.file(`${pre(F.projects)}${project}/${project} - Info & Messages.md`); // made by an older version
    const path = `${pre(F.projects)}${project}/${project}_Info.md`;
    const file = old ?? (await this.createNote(path, fill(await this.tpl("Project Info"), { project, title: project.replace(/_/g, " "), date: this.today() })));
    const quoted = text.split("\n").map((l) => `> ${l}`).join("\n");
    const when = this.stamp();
    const entry = `### ${when}${source ? ` · ${source}` : ""}${task ? ` · [[${task.basename}]]` : ""}\n${quoted}\n`;
    await this.edit(file, (c) => {
      const marker = "## Log";
      const i = c.indexOf(marker);
      if (i === -1) return c.replace(/\s+$/, "") + `\n\n${marker}\n\n${entry}`;
      const lineEnd = c.indexOf("\n", i);
      const at = lineEnd === -1 ? c.length : lineEnd + 1;
      return c.slice(0, at) + "\n" + entry + c.slice(at); // newest on top
    });
    if (task) {
      const flat = oneLine(text);
      const preview = flat.length > 60 ? flat.slice(0, 60) + "…" : flat;
      const line = `- ${when} · ${source || "Saved"} → [[${file.basename}]]: ${preview}`;
      await this.edit(task, (c) => insertUnderHeading(c, GATHER, line));
    }
    if (!quiet) this.noticeOpening(`Added to "${file.basename}", under Log.`, file, null, 7000);
  }

  /** A task with no project keeps the copied text inside its own Gather section. */
  async appendToTask(task: TFile, text: string, source: string): Promise<void> {
    const quoted = text.split("\n").map((l) => `    > ${l}`).join("\n");
    const head = `- ${this.stamp()} · ${source}:`;
    await this.edit(task, (c) => insertUnderHeading(c, GATHER, `${head}\n${quoted}`));
    this.noticeOpening(`Added to "${task.basename}", under 2 Gather.`, task, head, 7000);
  }

  // ---------- reports ----------

  async copyStatus(): Promise<void> {
    const date = this.today();
    const auto = buildStatus(await this.loadDays(), date);
    const daily = await this.ensureDaily(date);
    await this.edit(daily, (c) => replaceAutoBlock(c, "status", auto));
    const content = await this.app.vault.read(daily);
    const extra = content.split("\n").filter((l) => /^\*\*(Blocked|Next)/.test(l.trim()));
    const text = [`Status ${date}`, auto.replace(/\*\*/g, ""), ...extra.map((l) => l.replace(/\*\*/g, ""))].join("\n");
    let copied = false;
    try {
      await navigator.clipboard.writeText(text);
      copied = true;
    } catch {
      /* no clipboard access */
    }
    new Notice(copied ? "Status copied. Paste it into your chat." : "Status written into today's note (could not reach the clipboard).");
  }

  async weeklyReport(): Promise<void> {
    const ws = weekStart(this.today());
    const label = isoWeekLabel(ws);
    const path = `${pre(F.weekly)}${label}.md`;
    const file = await this.createNote(path, fill(await this.tpl("Weekly Review"), { date: ws, title: label, "monday:YYYY-MM-DD": ws }));
    const block = buildWeekBlock(await this.loadDays(), ws);
    await this.edit(file, (c) => replaceAutoBlock(c, "week", block));
    await this.openFile(file);
    new Notice("Weekly report updated with this week's numbers.");
  }
}

/** Type-ahead for folder boxes in the settings. */
class FolderSuggest extends AbstractInputSuggest<TFolder> {
  constructor(app: App, private input: HTMLInputElement) {
    super(app, input);
  }
  protected getSuggestions(query: string): TFolder[] {
    const q = query.toLowerCase();
    return this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder && !f.isRoot() && f.path.toLowerCase().includes(q))
      .slice(0, 50);
  }
  renderSuggestion(folder: TFolder, el: HTMLElement): void {
    el.setText(folder.path);
  }
  selectSuggestion(folder: TFolder): void {
    this.setValue(folder.path);
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
}

/** Type-ahead for note boxes in the settings (the daily template). */
class NoteSuggest extends AbstractInputSuggest<TFile> {
  constructor(app: App, private input: HTMLInputElement) {
    super(app, input);
  }
  protected getSuggestions(query: string): TFile[] {
    const q = query.toLowerCase();
    return this.app.vault.getMarkdownFiles().filter((f) => f.path.toLowerCase().includes(q)).slice(0, 50);
  }
  renderSuggestion(file: TFile, el: HTMLElement): void {
    el.setText(file.path.replace(/\.md$/, ""));
  }
  selectSuggestion(file: TFile): void {
    this.setValue(file.path.replace(/\.md$/, ""));
    this.input.dispatchEvent(new Event("input"));
    this.close();
  }
}

type FolderKey = keyof Folders;

class LoggerSettings extends PluginSettingTab {
  constructor(app: App, private plugin: WorkOSLogger) {
    super(app, plugin);
  }

  display(): void {
    const { containerEl } = this;
    const s = this.plugin.store.settings;
    containerEl.empty();
    const changed = async (refresh = true) => {
      await this.plugin.save();
      if (refresh) this.plugin.scheduleApply();
    };

    // ----- start here -----
    new Setting(containerEl)
      .setName("Use Work OS in this vault")
      .setDesc("Detect reads your Daily notes / Periodic Notes / Templates settings. Set up makes the folders and the few notes Work OS needs (nothing existing is changed).")
      .addButton((b) =>
        b.setButtonText("Detect from this vault").onClick(async () => {
          const found = await this.plugin.detectFromVault();
          new Notice(found ? `Found: ${found}` : "Nothing to detect. Fill in the folders below.", 8000);
          this.display();
        }),
      )
      .addButton((b) => b.setButtonText("Set up this vault").setCta().onClick(() => void this.plugin.setUpVault()));

    // ----- daily notes -----
    new Setting(containerEl).setName("Daily notes").setHeading();
    this.folder(containerEl, "Daily notes folder", "Where one note per day lives.", "daily", changed);
    const preview = (): string => `Today's note: ${this.plugin.todayPathPreview()}`;
    const fmt = new Setting(containerEl)
      .setName("Daily note name")
      .setDesc(preview())
      .addText((t) =>
        t.setPlaceholder("YYYY-MM-DD").setValue(s.dailyFormat).onChange(async (v) => {
          s.dailyFormat = v.trim() || "YYYY-MM-DD";
          fmt.setDesc(preview());
          await changed();
        }),
      );
    new Setting(containerEl)
      .setName("Daily note template")
      .setDesc('Leave empty to use "Daily" in the templates folder.')
      .addText((t) => {
        new NoteSuggest(this.app, t.inputEl);
        t.setPlaceholder("90 Templates/Daily").setValue(s.dailyTemplate).onChange(async (v) => {
          s.dailyTemplate = v.trim();
          await changed(false);
        });
      });

    // ----- logs -----
    new Setting(containerEl).setName("Logs").setHeading();
    new Setting(containerEl)
      .setName("Time log heading")
      .setDesc("Time lines are written under this heading in task and daily notes. Any level: ## Time Log, ### ⏱ Log. Lines under the old ## Time Log still count.")
      .addText((t) =>
        t.setPlaceholder(TIME_LOG).setValue(s.logHeading).onChange(async (v) => {
          s.logHeading = v;
          await changed();
        }),
      );
    new Setting(containerEl)
      .setName(`${QUICK_LOG} (Ctrl+Shift+J) writes under`)
      .setDesc(`Time log (default): one timeline per day, with ${QUICK_MARK} lines between the timed sessions. They are never counted as time.`)
      .addDropdown((d) => {
        d.addOption("log", "The time log heading");
        d.addOption("notes", "The notes heading");
        d.setValue(s.quickUnder).onChange(async (v) => {
          s.quickUnder = v === "notes" ? "notes" : "log";
          await changed(false);
        });
      });
    new Setting(containerEl)
      .setName("Notes heading")
      .setDesc(`Used by ${QUICK_LOG} when it is set to write under the notes heading.`)
      .addText((t) =>
        t.setPlaceholder(JOTS).setValue(s.notesHeading).onChange(async (v) => {
          s.notesHeading = v;
          await changed(false);
        }),
      );
    new Setting(containerEl)
      .setName("Newest at the top")
      .setDesc("Off: new lines go at the bottom of the section. On: right under the heading.")
      .addToggle((t) =>
        t.setValue(s.newestFirst).onChange(async (v) => {
          s.newestFirst = v;
          await changed(false);
        }),
      );
    new Setting(containerEl)
      .setName("Write to")
      .setDesc("For work on a task. Also on the Start screen. Work with no task always goes to the daily note.")
      .addDropdown((d) => {
        for (const o of LOG_TO) d.addOption(o.id, o.label);
        d.setValue(s.logTo).onChange(async (v) => {
          const pick = LOG_TO.find((o) => o.id === v);
          if (!pick) return;
          s.logTo = pick.id;
          await changed(false);
        });
      });

    // ----- folders -----
    new Setting(containerEl).setName("Folders").setHeading();
    this.folder(containerEl, "Tasks folder", "Tasks.md, All_Tasks.md, and task notes with no project (in its Tasks folder). Put the projects folder inside it to keep all work in one place.", "tasks", changed);
    this.folder(containerEl, "Projects folder", "One folder per project.", "projects", changed);
    this.folder(containerEl, "Templates folder", "Daily, Task Note, Meeting, Project… Built-in ones are used when a template is missing.", "templates", changed);
    this.folder(containerEl, "Work OS notes folder", "Home (scoreboard), Now (the running timer) and File History.", "system", changed);
    this.folder(containerEl, "Inbox folder", "Inbox.md, and notes waiting to be sorted.", "inbox", changed);
    this.folder(containerEl, "Weekly notes folder", "Where the weekly report (2026-W47) is written.", "weekly", changed);
    this.folder(containerEl, "Meetings folder", "", "meetings", changed);
    this.folder(containerEl, "Archive folder", "", "archive", changed);
    containerEl.createEl("p", { cls: "setting-item-description", text: "Changing a folder does not move notes that are already there." });

    // ----- goals -----
    new Setting(containerEl).setName("Goals").setHeading();
    const num = (name: string, desc: string, get: () => number, set: (n: number) => void) =>
      new Setting(containerEl).setName(name).setDesc(desc).addText((t) => {
        t.inputEl.type = "number";
        t.inputEl.min = "1";
        t.setValue(String(get())).onChange(async (v) => {
          const n = parseInt(v, 10);
          if (!isNaN(n) && n > 0) {
            set(n);
            await changed();
          }
        });
      });
    num("Daily goal (minutes)", "Logged minutes that fill the daily bar.", () => s.dailyGoalMins, (n) => (s.dailyGoalMins = n));
    num("Forgotten-timer check (minutes)", "If one session is longer than this, you are asked what to keep.", () => s.capMins, (n) => (s.capMins = n));
    new Setting(containerEl)
      .setName("Focus check-in")
      .setDesc("While a timer runs, ask \"Still focused?\" this often. Focused answers in a row build a run.")
      .addDropdown((d) => {
        for (const m of CHECK_IN_CHOICES) d.addOption(String(m), m === 0 ? "Off" : `Every ${m} minutes`);
        d.setValue(String(s.checkInMins)).onChange(async (v) => {
          s.checkInMins = parseInt(v, 10) || 0;
          await changed();
        });
      });
    new Setting(containerEl)
      .setName("\"Working on\" banner")
      .setDesc("A small bar that shows what you are timing, the clock and the next check-in.")
      .addToggle((t) =>
        t.setValue(s.focusBanner).onChange(async (v) => {
          s.focusBanner = v;
          await changed();
        }),
      );
    new Setting(containerEl)
      .setName("Celebrate finished work")
      .setDesc("A flower opens when you finish a task or save time. Its petals are the project's finished tasks, or how much of your daily goal is done. Petals fall when all of it is.")
      .addToggle((t) =>
        t.setValue(s.celebrate).onChange(async (v) => {
          s.celebrate = v;
          await changed();
        }),
      )
      .addButton((b) => b.setButtonText("Show me").onClick(() => cheer(containerEl.ownerDocument, b.buttonEl.getBoundingClientRect(), { head: "3 of 5 done", what: "This is what finishing a task looks like", note: "Project · 4 tasks finished this week", from: 0.4, to: 0.6, big: false })));
    new Setting(containerEl).setName("Weekends do not break the streak").addToggle((t) =>
      t.setValue(s.skipWeekends).onChange(async (v) => {
        s.skipWeekends = v;
        await changed();
      }),
    );
    new Setting(containerEl).setName("Recurring meetings").setDesc("One name per line. These appear when you start a meeting.").addTextArea((t) =>
      t.setValue(s.meetingSeries.join("\n")).onChange(async (v) => {
        s.meetingSeries = v.split("\n").map((x) => safeName(x)).filter(Boolean);
        await changed(false);
      }),
    );
  }

  private folder(el: HTMLElement, name: string, desc: string, key: FolderKey, changed: () => Promise<void>): void {
    const s = this.plugin.store.settings;
    new Setting(el)
      .setName(name)
      .setDesc(desc)
      .addText((t) => {
        new FolderSuggest(this.app, t.inputEl);
        t.setPlaceholder(DEFAULT_FOLDERS[key] || "(vault root)").setValue(s.folders[key]).onChange(async (v) => {
          s.folders[key] = cleanFolder(v);
          await changed();
        });
      });
  }
}