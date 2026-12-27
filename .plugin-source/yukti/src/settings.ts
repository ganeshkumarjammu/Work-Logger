import { cheer } from "../../shared/bloom";
import { PluginSettingTab, Setting, type App } from "obsidian";
import { BANNER_PLACES, PHONE_PLACES, PLACE_LABEL, PLACE_VERSION, computerPlace, parsePlace, type BannerPlace } from "../../shared/banner";
import { isTime, normalizeTime } from "../../shared/clock";
import { dailyPath, templateHeadings } from "../../shared/daily";
import { colourSettings, parseBar, parseFrame, type Bar, type Frame } from "../../shared/frame";
import { asHeading } from "../../shared/sections";
import type { WorkOsVault } from "../../shared/work-os";
import type YuktiPlugin from "./main";
import type { FieldFormat } from "./parse";
import type { FocusRun } from "./focus";
import { IGNORED, NOTE_VOCABS, SOMEDAY, cleanListName, type NoteVocab } from "./model";
import { SUMMARY_PLACES, type SummaryPlace } from "./note-log";

/** How much the banner says. */
export const BANNER_TEXTS = ["full", "task", "step"] as const;
export type BannerText = (typeof BANNER_TEXTS)[number];

export const CALENDAR_MODES = ["list", "dots", "off"] as const;
export type CalendarMode = (typeof CALENDAR_MODES)[number];

export interface YuktiSettings {
  /** Empty = whole vault. */
  includeFolders: string[];
  excludeFolders: string[];
  /** Each sub-folder (or note directly inside) is a project. */
  projectsFolder: string;
  /** Frontmatter tag that turns a note into a task note (also `type: task`). */
  taskNoteTag: string;
  /** Which status words and properties are written in task notes. */
  noteVocab: NoteVocab;
  /** Checkboxes under these headings are routine, not tasks. Without "#", any case. */
  ignoreHeadings: string[];
  /** Notes with one of these in `type` are skipped, unless they are task notes. */
  ignoreNoteTypes: string[];
  doneDays: number;
  wipLimit: number;
  inboxFile: string;
  fieldFormat: FieldFormat;
  /** Desktop only: Obsidian mobile has no status bar. The board banner covers phones. */
  showStatusBar: boolean;
  /** Minutes between "still focused?" check-ins. */
  checkInMinutes: number;
  /** The same for a routine's timer. 0 = no reminder. */
  routineRemindMinutes: number;
  /** Rewards: persisted across sessions. */
  focusPoints: number;
  bestStreak: number;
  focusedCheckIns: number;
  driftedCheckIns: number;
  /** Where the running task shows on every screen. */
  bannerComputer: BannerPlace;
  bannerPhone: BannerPlace;
  bannerText: BannerText;
  /** The colour around every window. */
  frame: Frame;
  /** The colour of the running bar. */
  bar: Bar;
  /** Which defaults the saved place was chosen under. See computerPlace. */
  bannerVersion: number;
  /** Ask "What can distract me?" before each focus. */
  askDistraction: boolean;
  /** Offer to pause Day Logger's timer before starting a focus. */
  oneClock: boolean;
  /** "HH:mm". After this, nothing more fits today. */
  dayEnd: string;
  /** Plain lines in the daily note for everything you focus on, finish or practise. */
  writeDaily: boolean;
  /** Empty = the Periodic Notes or Daily notes plugin's own settings. */
  dailyFolder: string;
  dailyFormat: string;
  dailyHeading: string;
  taskLogHeading: string;
  /** Where the log's heading goes when a task note doesn't have it yet. */
  taskLogPlace: "top" | "bottom";
  summaryPlace: SummaryPlace;
  /** Heading in the quick-add file. Empty = the end of the file. */
  inboxHeading: string;
  /** Also write "[mins:: 45]" on finished lines, for Work OS Logger and Dataview totals. */
  minsField: boolean;
  /** Time spent and purpose, kept as fields on the task itself. */
  writeSpent: boolean;
  writeWhy: boolean;
  showPhoneHeader: boolean;
  /** Sections you closed on Today and Plan tomorrow. */
  folded: string[];
  /** What the Calendar plugin shows of your tasks. */
  calendar: CalendarMode;
  /** The day beside the month on a wide screen, instead of below it. */
  calendarSide: boolean;
  /** Pieces fly when something is finished. */
  celebrate: boolean;
  /** What "Add task" makes by default: a task note from the template, or one checkbox line in the inbox. */
  newTaskAs: "note" | "line";
  /** Template for new task notes. `{{title}}`-style codes are filled. Empty = built-in template. */
  taskTemplate: string;
  /** Where task notes with no project go. Empty = `<projects folder>/Tasks`. */
  tasksFolder: string;
  /** Where the calendar puts a new goal. Empty = beside the quick-add file. */
  goalsFolder: string;
  /** Open tasks older than this leave the board and wait in Review. */
  staleDays: number;
  /** Real time for tasks in a day, after work, meals and travel. */
  dailyMinutes: number;
  /** One line per day: finished, slipped and why, and the correction. */
  dayLogFile: string;
  focusLogFile: string;
  timeInTaskNotes: boolean;
  /** Your own off-the-board lists, offered in "Move to…". Someday and Ignored are built in. */
  lists: string[];
  /** One note for every practice: what you're practising, and each session. */
  practiceFile: string;
  /** Where each routine's own note goes. "" = beside the day log. */
  ritualFolder: string;
  /** Parts for the note of a new routine. "" = the built-in ones. */
  skillTemplate: string;
}

export const DEFAULT_SETTINGS: YuktiSettings = {
  includeFolders: [],
  excludeFolders: [".trash"],
  projectsFolder: "Projects",
  taskNoteTag: "task",
  noteVocab: "default",
  ignoreHeadings: [],
  ignoreNoteTypes: [],
  doneDays: 7,
  wipLimit: 3,
  inboxFile: "Tasks Inbox.md",
  fieldFormat: "dataview",
  showStatusBar: true,
  checkInMinutes: 25,
  routineRemindMinutes: 0,
  focusPoints: 0,
  bestStreak: 0,
  focusedCheckIns: 0,
  driftedCheckIns: 0,
  bannerComputer: "top",
  bannerPhone: "top",
  bannerText: "full",
  frame: "honey",
  bar: "honey",
  bannerVersion: PLACE_VERSION,
  askDistraction: true,
  oneClock: true,
  dayEnd: "22:00",
  writeDaily: true,
  dailyFolder: "",
  dailyFormat: "",
  dailyHeading: "## Log",
  taskLogHeading: "## Time log",
  taskLogPlace: "bottom",
  summaryPlace: "top",
  inboxHeading: "",
  minsField: false,
  writeSpent: true,
  writeWhy: true,
  showPhoneHeader: true,
  folded: ["tomorrow"],
  calendar: "list",
  calendarSide: false,
  celebrate: true,
  newTaskAs: "note",
  taskTemplate: "",
  tasksFolder: "",
  goalsFolder: "",
  staleDays: 14,
  dailyMinutes: 120,
  dayLogFile: "Day Log.md",
  focusLogFile: "Focus Log.md",
  timeInTaskNotes: true,
  lists: ["Waiting for someone", "Ideas"],
  practiceFile: "Practice.md",
  ritualFolder: "",
  skillTemplate: "",
};

/**
 * These change all day while you work. In the settings file, two devices would keep changing the same lines
 * and every sync could end in a conflict, so each device remembers its own.
 */
const DEVICE_KEYS = ["folded", "calendarSide", "focusPoints", "bestStreak", "focusedCheckIns", "driftedCheckIns"] as const satisfies readonly (keyof YuktiSettings)[];
export type DeviceSettings = Pick<YuktiSettings, (typeof DEVICE_KEYS)[number]>;

export const deviceSettings = (s: YuktiSettings): DeviceSettings => ({
  folded: s.folded, calendarSide: s.calendarSide, focusPoints: s.focusPoints, bestStreak: s.bestStreak, focusedCheckIns: s.focusedCheckIns, driftedCheckIns: s.driftedCheckIns,
});

/** The file's settings, with what this device remembers on top. */
export function withDevice(file: YuktiSettings, device: unknown): YuktiSettings {
  if (typeof device !== "object" || device === null) return file;
  const d = device as Record<string, unknown>;
  const own = Object.fromEntries(DEVICE_KEYS.filter((k) => k in d).map((k) => [k, d[k]]));
  return parseSettings({ ...file, ...own });
}

/** Clean, no repeats, and never a second Someday or Ignored. */
export function parseLists(v: unknown, fallback: string[]): string[] {
  if (!Array.isArray(v)) return fallback;
  const seen = new Set([SOMEDAY.toLowerCase(), IGNORED.toLowerCase()]);
  const out: string[] = [];
  for (const x of v) {
    const name = typeof x === "string" ? cleanListName(x) : "";
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push(name);
  }
  return out;
}

/** Runs saved by older versions only had one label for task and step. */
export function parseRun(v: unknown): FocusRun | null {
  if (typeof v !== "object" || v === null) return null;
  const r = v as Record<string, unknown>;
  const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
  const text = (x: unknown): string => (typeof x === "string" ? x : "");
  const startedAt = num(r["startedAt"]);
  const label = text(r["title"]) || text(r["taskLabel"]);
  if (!label || startedAt === null) return null;
  const old = typeof r["title"] !== "string";
  const [title = label, ...steps] = old ? label.split(" › ") : [label];
  const nextCheckAt = num(r["nextCheckAt"]);
  return {
    title,
    what: old ? steps.join(" › ") : text(r["what"]),
    path: text(r["path"]) || null,
    project: text(r["project"]) || null,
    practice: text(r["practice"]) || null,
    why: text(r["why"]),
    intention: text(r["intention"]),
    threat: text(r["threat"]),
    startedAt,
    banked: num(r["banked"]) ?? 0,
    remind: num(r["remind"]) ?? (nextCheckAt === null ? 0 : DEFAULT_SETTINGS.checkInMinutes),
    nextCheckAt,
    pausedAt: num(r["pausedAt"]),
    streak: num(r["streak"]) ?? 0,
    points: num(r["points"]) ?? 0,
  };
}

export function normalizeFolder(p: string): string {
  return p.trim().replace(/\\/g, "/").replace(/^\/+|\/+$/g, "");
}

function folderList(v: unknown, fallback: string[]): string[] {
  if (!Array.isArray(v)) return fallback;
  return v.filter((x): x is string => typeof x === "string").map(normalizeFolder).filter((x) => x.length > 0);
}

/** Names typed one per line: no "#", no repeats, lower case, because they are compared that way. */
const nameList = (v: unknown): string[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.replace(/^#+\s*/, "").trim().toLowerCase()).filter((x) => x !== ""))] : [];

function str(v: unknown, fallback: string): string {
  return typeof v === "string" ? v : fallback;
}

function int(v: unknown, fallback: number, min: number, max: number): number {
  return typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, Math.round(v))) : fallback;
}

const bool = (v: unknown, fallback: boolean): boolean => (typeof v === "boolean" ? v : fallback);

/** Saved data is untrusted: narrow every field, fall back to defaults. */
export function parseSettings(raw: unknown): YuktiSettings {
  const d = DEFAULT_SETTINGS;
  if (typeof raw !== "object" || raw === null) return { ...d };
  const r = raw as Record<string, unknown>;
  return {
    includeFolders: folderList(r["includeFolders"], d.includeFolders),
    excludeFolders: folderList(r["excludeFolders"], d.excludeFolders),
    projectsFolder: normalizeFolder(str(r["projectsFolder"], d.projectsFolder)),
    taskNoteTag: str(r["taskNoteTag"], d.taskNoteTag).replace(/^#/, "").trim(),
    noteVocab: NOTE_VOCABS.find((x) => x === r["noteVocab"]) ?? d.noteVocab,
    ignoreHeadings: nameList(r["ignoreHeadings"]),
    ignoreNoteTypes: nameList(r["ignoreNoteTypes"]),
    doneDays: int(r["doneDays"], d.doneDays, 1, 365),
    wipLimit: int(r["wipLimit"], d.wipLimit, 1, 20),
    inboxFile: str(r["inboxFile"], d.inboxFile).trim() || d.inboxFile,
    fieldFormat: r["fieldFormat"] === "emoji" ? "emoji" : "dataview",
    showStatusBar: typeof r["showStatusBar"] === "boolean" ? r["showStatusBar"] : d.showStatusBar,
    checkInMinutes: int(r["checkInMinutes"], d.checkInMinutes, 1, 180),
    routineRemindMinutes: int(r["routineRemindMinutes"], d.routineRemindMinutes, 0, 180),
    focusPoints: int(r["focusPoints"], 0, 0, Number.MAX_SAFE_INTEGER),
    bestStreak: int(r["bestStreak"], 0, 0, 100000),
    focusedCheckIns: int(r["focusedCheckIns"], 0, 0, Number.MAX_SAFE_INTEGER),
    driftedCheckIns: int(r["driftedCheckIns"], 0, 0, Number.MAX_SAFE_INTEGER),
    bannerComputer: computerPlace({ place: r["bannerComputer"], version: r["bannerVersion"], chosen: r["bannerChosen"] }, d.bannerComputer),
    bannerVersion: PLACE_VERSION,
    // Turned the old phone pill off? Then the banner stays off there too.
    bannerPhone: parsePlace(r["bannerPhone"], r["showMobilePill"] === false ? "off" : d.bannerPhone),
    bannerText: BANNER_TEXTS.find((x) => x === r["bannerText"]) ?? d.bannerText,
    frame: parseFrame(r["frame"]),
    bar: parseBar(r["bar"]),
    askDistraction: bool(r["askDistraction"], d.askDistraction),
    oneClock: bool(r["oneClock"], d.oneClock),
    dayEnd: isTime(str(r["dayEnd"], "")) ? str(r["dayEnd"], "") : d.dayEnd,
    writeDaily: bool(r["writeDaily"], d.writeDaily),
    dailyFolder: normalizeFolder(str(r["dailyFolder"], d.dailyFolder)),
    dailyFormat: str(r["dailyFormat"], d.dailyFormat).trim(),
    dailyHeading: asHeading(str(r["dailyHeading"], ""), d.dailyHeading),
    taskLogHeading: asHeading(str(r["taskLogHeading"], ""), d.taskLogHeading),
    taskLogPlace: r["taskLogPlace"] === "top" ? "top" : "bottom",
    summaryPlace: SUMMARY_PLACES.find((x) => x === r["summaryPlace"]) ?? d.summaryPlace,
    inboxHeading: str(r["inboxHeading"], d.inboxHeading).trim(),
    minsField: bool(r["minsField"], d.minsField),
    writeSpent: bool(r["writeSpent"], d.writeSpent),
    writeWhy: bool(r["writeWhy"], d.writeWhy),
    showPhoneHeader: typeof r["showPhoneHeader"] === "boolean" ? r["showPhoneHeader"] : d.showPhoneHeader,
    folded: Array.isArray(r["folded"]) ? r["folded"].filter((x): x is string => typeof x === "string") : d.folded,
    calendar: CALENDAR_MODES.find((x) => x === r["calendar"]) ?? d.calendar,
    calendarSide: bool(r["calendarSide"], d.calendarSide),
    celebrate: bool(r["celebrate"], d.celebrate),
    newTaskAs: r["newTaskAs"] === "line" ? "line" : "note",
    taskTemplate: normalizeFolder(str(r["taskTemplate"], d.taskTemplate)),
    tasksFolder: normalizeFolder(str(r["tasksFolder"], d.tasksFolder)),
    goalsFolder: normalizeFolder(str(r["goalsFolder"], d.goalsFolder)),
    staleDays: int(r["staleDays"], d.staleDays, 3, 365),
    dailyMinutes: int(r["dailyMinutes"], d.dailyMinutes, 15, 960),
    dayLogFile: str(r["dayLogFile"], d.dayLogFile).trim() || d.dayLogFile,
    // Not set yet: next to the day log, wherever that lives in this vault.
    focusLogFile: str(r["focusLogFile"], "").trim() || str(r["dayLogFile"], d.dayLogFile).trim().replace(/[^/]*$/, d.focusLogFile),
    timeInTaskNotes: typeof r["timeInTaskNotes"] === "boolean" ? r["timeInTaskNotes"] : d.timeInTaskNotes,
    lists: parseLists(r["lists"], d.lists),
    practiceFile: str(r["practiceFile"], d.practiceFile).trim() || d.practiceFile,
    ritualFolder: normalizeFolder(str(r["ritualFolder"], d.ritualFolder)),
    skillTemplate: normalizeFolder(str(r["skillTemplate"], d.skillTemplate)),
  };
}

/** A first start (nothing saved), or settings from the Yukti that came with Work OS, which had no daily log yet. */
export const needsWorkOsSetup = (raw: unknown): boolean => {
  if (typeof raw !== "object" || raw === null) return true;
  const r = raw as Record<string, unknown>;
  return r["noteVocab"] === "workos" && r["dailyHeading"] === undefined;
};

/** Fits a Work OS vault without asking. Anything you already chose wins. */
export function workOsSettings(v: WorkOsVault, saved: unknown): YuktiSettings {
  const fits: Partial<YuktiSettings> = {
    noteVocab: "workos", minsField: true, dailyHeading: v.logHeading, taskLogHeading: v.logHeading, summaryPlace: "list", newTaskAs: "line", fieldFormat: "emoji",
    ignoreHeadings: ["shutdown", "habits", "clean-up"], ignoreNoteTypes: ["project-learning", "project-explain"], excludeFolders: [".trash", ...v.others],
    ...(v.projects ? { projectsFolder: v.projects } : {}),
    ...(v.tasks ? { tasksFolder: v.tasks, inboxFile: `${v.tasks}/Tasks.md`, inboxHeading: "## Next (this week)" } : {}),
  };
  return parseSettings({ ...fits, ...(typeof saved === "object" ? saved : {}) });
}

const under = (path: string, folder: string): boolean => path === folder || path.startsWith(`${folder}/`);

export function isIncluded(path: string, s: YuktiSettings): boolean {
  if (s.excludeFolders.some((f) => under(path, f))) return false;
  return s.includeFolders.length === 0 || s.includeFolders.some((f) => under(path, f));
}

export class YuktiSettingTab extends PluginSettingTab {
  constructor(app: App, private readonly plugin: YuktiPlugin) {
    super(app, plugin);
  }

  /** Which groups are open, so changing a setting never folds the page under you. */
  private readonly open = new Set<string>(["Focus"]);

  /** One folding group: its name, and what it's for. */
  private group(name: string, about: string): HTMLElement {
    const box = this.containerEl.createEl("details", { cls: "th-set-group" });
    box.open = this.open.has(name);
    box.addEventListener("toggle", () => (box.open ? this.open.add(name) : this.open.delete(name)));
    const sum = box.createEl("summary");
    sum.createSpan({ cls: "th-set-name", text: name });
    sum.createSpan({ cls: "th-set-about", text: about });
    return box.createDiv({ cls: "th-set-body" });
  }

  override display(): void {
    const { containerEl } = this;
    containerEl.empty();
    const s = this.plugin.settings;
    const save = async (patch: Partial<YuktiSettings>): Promise<void> => {
      this.plugin.settings = { ...this.plugin.settings, ...patch };
      await this.plugin.saveSettings();
    };
    const lines = (v: string): string[] => v.split("\n").map(normalizeFolder).filter((x) => x.length > 0);
    const text = (to: HTMLElement, name: string, desc: string, value: string, placeholder: string, set: (v: string) => Partial<YuktiSettings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addText((t) => t.setPlaceholder(placeholder).setValue(value).onChange((v) => void save(set(v))));
    const toggle = (to: HTMLElement, name: string, desc: string, value: boolean, set: (v: boolean) => Partial<YuktiSettings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addToggle((t) => t.setValue(value).onChange((v) => void save(set(v))));
    const pick = <T extends string>(to: HTMLElement, name: string, desc: string, value: T, options: readonly (readonly [T, string])[], set: (v: T) => Partial<YuktiSettings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addDropdown((d) => {
        for (const [v, label] of options) d.addOption(v, label);
        d.setValue(value).onChange((v) => {
          const hit = options.find(([x]) => x === v);
          if (hit) void save(set(hit[0]));
        });
      });
    const slider = (to: HTMLElement, name: string, desc: string, value: number, min: number, max: number, set: (v: number) => Partial<YuktiSettings>): Setting =>
      new Setting(to).setName(name).setDesc(desc).addSlider((sl) => sl.setLimits(min, max, 1).setValue(value).setDynamicTooltip().onChange((v) => void save(set(v))));

    // ---------- 1. Focus ----------
    const focus = this.group("Focus", "What you're asked, and how often you're reminded");
    slider(focus, "Remind me every … minutes", "The usual choice in the Start focus window. Yukti asks whether you stayed on the task. An honest yes is 10 points and a longer streak.", s.checkInMinutes, 1, 90, (v) => ({ checkInMinutes: v }));
    slider(focus, "Remind me during a routine every … minutes", "The usual choice when you start a routine. 0 = no reminder.", s.routineRemindMinutes, 0, 90, (v) => ({ routineRemindMinutes: v }));
    toggle(focus, "Ask what can distract me", "Before each focus, asks what may pull you away and tells you to remove it. Check-ins remind you of it. Purpose is always asked.", s.askDistraction, (v) => ({ askDistraction: v }));
    toggle(focus, "One timer at a time", "If Day Logger's or Work OS Logger's timer is running, asks to pause it first, and offers to go back to it afterwards. Only matters if you use one of them.", s.oneClock, (v) => ({ oneClock: v }));
    const total = s.focusedCheckIns + s.driftedCheckIns;
    new Setting(focus).setName("Your focus record")
      .setDesc(`${s.focusPoints} points · best streak ${s.bestStreak} · focused ${s.focusedCheckIns} of ${total} check-ins${total > 0 ? ` (${Math.round((s.focusedCheckIns / total) * 100)}%)` : ""}`);

    const look = this.group("Colours", "The running bar and the windows, here and in Day Logger");
    colourSettings(look, s, (patch) => void save(patch));

    // ---------- 2. Banner ----------
    const banner = this.group("Running task on screen", "The running bar, the status bar and the phone's top bar");
    pick(banner, "Running bar on a computer", "Project, task, step and why, with the clock, Pause and Stop. The small button turns it into a little timer you can drag anywhere. In Yukti itself the card at the top shows it instead.", s.bannerComputer, BANNER_PLACES.map((p) => [p, PLACE_LABEL[p]] as const), (v) => ({ bannerComputer: v }));
    pick(banner, "Running bar on a phone", "The same, floating over the note.", s.bannerPhone, PHONE_PLACES.map((p) => [p, { off: "Off", top: "Top", bottom: "Bottom" }[p]] as const), (v) => ({ bannerPhone: v }));
    pick(banner, "Running bar text", "How much it says.", s.bannerText, [["full", "Project, task and step"], ["task", "Task and step"], ["step", "Step only"]], (v) => ({ bannerText: v }));
    toggle(banner, "Current task in the status bar", "Computer only. Click it to open the task.", s.showStatusBar, (v) => ({ showStatusBar: v }));
    toggle(banner, "Button in the phone's top bar", "One button at the top of every note. Tap it for Yukti, Focus and Day Logger. Off = nothing there.", s.showPhoneHeader, (v) => ({ showPhoneHeader: v }));

    // ---------- 3. Day ----------
    const day = this.group("Today and planning", "How much fits in a day, and when old tasks go to Review");
    new Setting(day).setName("Free time a day").setDesc("Real time for tasks, after work, meals and travel, in minutes. Today uses it to say what still fits.")
      .addSlider((sl) => sl.setLimits(15, 720, 15).setValue(s.dailyMinutes).setDynamicTooltip().onChange((v) => void save({ dailyMinutes: v })));
    const end = text(day, "My day ends at", "After this, nothing more fits today. Write it like 22:00.", s.dayEnd, "22:00", () => ({}));
    end.controlEl.querySelector("input")?.addEventListener("change", (e) => {
      const box = e.target as HTMLInputElement;
      const v = normalizeTime(box.value);
      if (isTime(v)) void save({ dayEnd: v });
      box.value = isTime(v) ? v : this.plugin.settings.dayEnd;
    });
    slider(day, "Tasks at a time", "How many tasks Today shows, and when the board warns about Do now. Three is a good number.", s.wipLimit, 1, 10, (v) => ({ wipLimit: v }));
    slider(day, "Send old tasks to Review after … days", "Open tasks older than this leave the board. Nothing is deleted: Review asks what to do with each one.", s.staleDays, 3, 90, (v) => ({ staleDays: v }));
    slider(day, "Show done tasks from the last … days", "On the board and on project pages.", s.doneDays, 1, 60, (v) => ({ doneDays: v }));
    toggle(day, "Celebrate finished tasks", "A flower opens when you finish a task or a routine, or stop the timer: each open petal is a part of your day done. A small blossom for a step, and falling petals when the day's list is done.", s.celebrate, (v) => ({ celebrate: v }))
      .addButton((b) => b.setButtonText("Show me").onClick(() => cheer(containerEl.ownerDocument, b.buttonEl.getBoundingClientRect(), { head: "3 of 5 done", what: "This is what finishing a task looks like", note: "For: the reason you gave it", from: 0.4, to: 0.6, big: false })));
    toggle(day, "Calendar: day beside the month", "On a wide screen. Off = the day's list is below the month.", s.calendarSide, (v) => ({ calendarSide: v }));
    pick(day, "Tasks in the Calendar plugin", "Dots on their days: red = deadline, accent colour = planned. Needs the Calendar plugin.", s.calendar, [["list", "Dots and a list"], ["dots", "Dots only"], ["off", "Off"]], (v) => ({ calendar: v }));
    new Setting(day).setName("Your lists").setDesc("One per line. You can move any task into one. It leaves the board and is kept under Review. Someday and Ignored are always there.")
      .addTextArea((t) => t.setPlaceholder("Waiting for someone\nIdeas").setValue(s.lists.join("\n")).onChange((v) => void save({ lists: parseLists(v.split("\n"), []) })));

    // ---------- 4. Written: my day ----------
    const daily = this.group("Written in the daily note", "One line for everything you focus on, finish or practise");
    toggle(daily, "Write in the daily note", "Written the moment you start, completed when you stop.", s.writeDaily, (v) => ({ writeDaily: v }));
    const where = (): string => `Today's note: ${dailyPath(this.app, this.plugin.settings, Date.now())}. Leave empty to follow Periodic Notes or Daily notes.`;
    const folder = text(daily, "Folder", where(), s.dailyFolder, "Follow the daily notes plugin", (v) => ({ dailyFolder: normalizeFolder(v) }));
    const format = text(daily, "Name of the note", "A date pattern like YYYY-MM-DD. Leave empty to follow Periodic Notes or Daily notes.", s.dailyFormat, "Follow the daily notes plugin", (v) => ({ dailyFormat: v.trim() }));
    for (const x of [folder, format]) x.controlEl.addEventListener("input", () => window.setTimeout(() => folder.setDesc(where()), 0));
    this.heading(daily, "Under which heading", "Lines go in time order under it. It's added if it's missing.", s.dailyHeading, templateHeadings(this.app, s), (v) => save({ dailyHeading: v }), DEFAULT_SETTINGS.dailyHeading);

    // ---------- 5. Written: the task ----------
    const task = this.group("Written in the task", "The log inside a task note, and the fields kept on every task");
    toggle(task, "Keep a log in task notes", "Every session with its start, end, time and what you did.", s.timeInTaskNotes, (v) => ({ timeInTaskNotes: v }));
    this.heading(task, "Name of the log", "The heading its lines go under, such as “Time log” or “Work log”.", s.taskLogHeading, [], (v) => save({ taskLogHeading: v }), DEFAULT_SETTINGS.taskLogHeading);
    pick(task, "Where the log goes", "For notes that don't have the heading yet. Move the heading yourself and it stays where you put it.", s.taskLogPlace, [["bottom", "At the end"], ["top", "Under the title"]], (v) => ({ taskLogPlace: v }));
    pick(task, "Purpose and total time", "In task notes two lines, in routine notes a summary: days done and missed, consistency, total time.", s.summaryPlace, [["top", "Under the title"], ["list", "Above the log"], ["off", "Don't write them"]], (v) => ({ summaryPlace: v }));
    toggle(task, "Also write minutes as [mins:: 45]", "On every finished line, here and in the daily note, so Work OS Logger or a Dataview table can add them up.", s.minsField, (v) => ({ minsField: v }));
    pick(task, "Words used in task notes", "Both are always read. Work OS: todo and doing, est_mins, actual_mins and done, new tasks and projects the way Work OS makes them, and a line that only links to a task note isn't listed twice.", s.noteVocab, [["default", "Yukti: open, in-progress, estimate, spent"], ["workos", "Work OS: todo, doing, est_mins, actual_mins"]], (v) => ({ noteVocab: v }));
    toggle(task, "Keep time spent on the task", "As “spent”. Turn it off and Yukti can't learn your real pace or say what's left.", s.writeSpent, (v) => ({ writeSpent: v }));
    toggle(task, "Keep the purpose on the task", "As “why”, so it's filled in for you next time.", s.writeWhy, (v) => ({ writeWhy: v }));

    // ---------- 6. Files ----------
    const files = this.group("Yukti's own notes", "Its records. Their line format is fixed, because the totals are read from them");
    text(files, "Focus Log", "Every focus on a task with its start and end. Routines keep theirs in their own notes.", s.focusLogFile, "Focus Log.md", (v) => ({ focusLogFile: v.trim() || DEFAULT_SETTINGS.focusLogFile }));
    text(files, "Day Log", "One line per day from Plan tomorrow: finished, slipped and why, and your correction.", s.dayLogFile, "Day Log.md", (v) => ({ dayLogFile: v.trim() || DEFAULT_SETTINGS.dayLogFile }));
    text(files, "Old Practice note", "Only for routines made before 1.27. What it knew is moved into each routine's own note, once.", s.practiceFile, "Practice.md", (v) => ({ practiceFile: v.trim() || DEFAULT_SETTINGS.practiceFile }));
    text(files, "Template for a new routine", "Its “## ” parts go into the note of every routine you add. Codes filled: {{title}} {{date}}. Keep “Try next”, “What works” and “What doesn't work”: Yukti writes there. Empty = the built-in one.", s.skillTemplate, "Templates/Routine.md", (v) => ({ skillTemplate: normalizeFolder(v) }));
    text(files, "Folder for routine notes", "Each routine has one note here, and it holds everything: the plan, every time, your words. Empty = beside the Day Log.", s.ritualFolder, "Routines", (v) => ({ ritualFolder: normalizeFolder(v) }));

    // ---------- 7. New tasks ----------
    const fresh = this.group("New tasks", "What “Add task” makes, and where it goes");
    pick(fresh, "New tasks are created as", "Task note: a full note from your template. Single line: one checkbox in the quick-add file.", s.newTaskAs, [["note", "Task note (from template)"], ["line", "Single line"]], (v) => ({ newTaskAs: v }));
    text(fresh, "Task note template", "Codes filled: {{title}} {{date}} {{datetime}} {{priority}} {{eisenhower}} {{deadline}} {{project}} {{next_action}} {{done_when}}. Empty = the built-in one.", s.taskTemplate, "Templates/Task Note.md", (v) => ({ taskTemplate: normalizeFolder(v) }));
    text(fresh, "Folder for task notes with no project", "Task notes with a project go into that project's folder. Empty = <projects folder>/Tasks.", s.tasksFolder, "Projects/Tasks", (v) => ({ tasksFolder: normalizeFolder(v) }));
    text(fresh, "Folder for new goals", "A goal added in the calendar becomes a note here, with type: goal and its deadline. Empty = beside the quick-add file.", s.goalsFolder, "Goals", (v) => ({ goalsFolder: normalizeFolder(v) }));
    text(fresh, "Quick-add file", "Single lines go here.", s.inboxFile, "Tasks Inbox.md", (v) => ({ inboxFile: v.trim() || DEFAULT_SETTINGS.inboxFile }));
    text(fresh, "Heading in the quick-add file", "Empty = the end of the file.", s.inboxHeading, "Tasks", (v) => ({ inboxHeading: v.trim() }));
    pick(fresh, "How dates and priority are written", "Both are always read.", s.fieldFormat, [["dataview", "Dataview: [priority:: high]"], ["emoji", "Tasks emoji: ⏫ ✅"]], (v) => ({ fieldFormat: v }));

    // ---------- 8. Read ----------
    const read = this.group("Which notes are read", "Folders to search, and what counts as a project or a task note");
    new Setting(read).setName("Only look in these folders").setDesc("One folder per line. Leave empty to scan the whole vault.")
      .addTextArea((t) => t.setPlaceholder("01_Journal\n02_Projects").setValue(s.includeFolders.join("\n")).onChange((v) => void save({ includeFolders: lines(v) })));
    new Setting(read).setName("Ignore these folders").setDesc("One folder per line. Put templates and archives here so their checkboxes don't show up. To hide one note, add `tasks: false` to its properties.")
      .addTextArea((t) => t.setPlaceholder("Templates\nArchive").setValue(s.excludeFolders.join("\n")).onChange((v) => void save({ excludeFolders: lines(v) })));
    text(read, "Projects folder", "Each sub-folder, or note directly inside, counts as one project. Notes with `type: project` anywhere also count.", s.projectsFolder, "Projects", (v) => ({ projectsFolder: normalizeFolder(v) }));
    new Setting(read).setName("Ignore checkboxes under these headings").setDesc("One per line. For routines such as a daily shutdown list.")
      .addTextArea((t) => t.setPlaceholder("Shutdown\nHabits").setValue(s.ignoreHeadings.join("\n")).onChange((v) => void save({ ignoreHeadings: nameList(v.split("\n")) })));
    new Setting(read).setName("Ignore these kinds of notes").setDesc("One per line: the note's `type` property. Task notes are always read.")
      .addTextArea((t) => t.setPlaceholder("project-learning").setValue(s.ignoreNoteTypes.join("\n")).onChange((v) => void save({ ignoreNoteTypes: nameList(v.split("\n")) })));
    text(read, "Task note tag", "A note with this tag in its properties (or `type: task`) is one task. Its checkboxes are its steps.", s.taskNoteTag, "task", (v) => ({ taskNoteTag: v.replace(/^#/, "").trim() }));
  }

  /** A heading typed by hand, with the ones in your template offered. Saved when you leave the box, so half a word never becomes a heading. */
  private heading(to: HTMLElement, name: string, desc: string, value: string, offered: readonly string[], set: (v: string) => Promise<void>, fallback: string): void {
    const row = new Setting(to).setName(name).setDesc(desc);
    let box: HTMLInputElement | null = null;
    if (offered.length > 0) {
      row.addDropdown((d) => {
        for (const h of [...new Set([value, ...offered])]) d.addOption(h, h.replace(/^#+\s*/, ""));
        d.setValue(value).onChange((v) => {
          if (box) box.value = v;
          void set(v);
        });
      });
    }
    row.addText((t) => {
      t.setPlaceholder(fallback).setValue(value);
      box = t.inputEl;
      t.inputEl.addEventListener("change", () => {
        const v = asHeading(t.inputEl.value, fallback);
        t.inputEl.value = v;
        void set(v);
      });
    });
  }
}
