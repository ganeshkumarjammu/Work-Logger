import { parseBar, parseFrame, type Bar, type Frame } from "../../shared/frame";
import { PLACE_VERSION, computerPlace, parsePlace, type BannerPlace } from "../../shared/banner";
import { isObj, type DailySettings } from "../../shared/daily";

/** What a line in the log can be. */
export const KINDS = ["activity", "idea", "thought", "lesson"] as const;
export type Kind = (typeof KINDS)[number];

export const KIND_INFO: Record<Kind, { label: string; plural: string; mark: string; ask: string; example: string }> = {
  activity: { label: "Activity", plural: "Activities", mark: "", ask: "What did you do?", example: "e.g. Called the bank" },
  idea: { label: "Idea", plural: "Ideas", mark: "💡", ask: "What's the idea?", example: "e.g. Send the weekly summary by script" },
  thought: { label: "Thought", plural: "Thoughts", mark: "💭", ask: "What's on your mind?", example: "e.g. I plan more than I can do" },
  lesson: { label: "Lesson", plural: "Lessons", mark: "🎓", ask: "What did you learn?", example: "e.g. Check the units before solving" },
};

export const SAVE_TO = ["both", "task", "daily"] as const;
export type SaveTo = (typeof SAVE_TO)[number];

export const PART_STYLES = { plain: "Plain", bold: "Bold", italic: "Italic", code: "Code box", highlight: "Highlight" } as const;
export type PartStyle = keyof typeof PART_STYLES;

/** Where one kind of line goes. */
export interface Place {
  /** Empty = the same heading as everything else. */
  heading: string;
  /** Without "#". Empty = no tag. */
  tag: string;
}

export interface Settings extends DailySettings {
  places: Record<Kind, Place>;
  taskHeading: string;
  syncTaskNotesTimeEntries: boolean;
  taskFolder: string;
  /** Offered next time. "" = none. */
  lastTaskPath: string;
  saveTo: SaveTo;
  timeStyle: PartStyle;
  textStyle: PartStyle;
  durationStyle: PartStyle;
  /** {time} {text} {duration} {task}. "" = the three styles. */
  customFormat: string;
  /** Also write "[mins:: 45]" after the time, for Work OS Logger and Dataview totals. */
  minsField: boolean;
  bannerComputer: BannerPlace;
  bannerPhone: BannerPlace;
  /** Which defaults the saved place was chosen under. See computerPlace. */
  bannerVersion: number;
  /** Usual minutes until "Still doing this?". 0 = never. */
  remind: number;
  /** Which default the reminder was saved under: until 2.8.0 it was 45 minutes. */
  remindVersion: number;
  /** The colours of the windows and the running bar, when Yukti isn't there to say. */
  frame: Frame;
  bar: Bar;
  // Together with Yukti.
  oneClock: boolean;
  offerTasks: boolean;
  offerAddTask: boolean;
  countInTask: boolean;
}

export const DEFAULTS: Settings = {
  dailyFolder: "",
  dailyFormat: "",
  dailyHeading: "## Log",
  places: { activity: { heading: "", tag: "" }, idea: { heading: "", tag: "idea" }, thought: { heading: "", tag: "" }, lesson: { heading: "", tag: "" } },
  taskHeading: "## Time log",
  syncTaskNotesTimeEntries: true,
  taskFolder: "",
  lastTaskPath: "",
  saveTo: "both",
  timeStyle: "code",
  textStyle: "bold",
  durationStyle: "italic",
  customFormat: "",
  minsField: false,
  bannerComputer: "top",
  bannerPhone: "top",
  bannerVersion: PLACE_VERSION,
  remind: 10,
  remindVersion: 2,
  frame: "honey",
  bar: "honey",
  oneClock: true,
  offerTasks: true,
  offerAddTask: true,
  countInTask: true,
};

/** What a line is about: a note, or one checkbox inside a note. */
export interface Target {
  path: string;
  title: string;
  /** false = a checkbox in a shared note, so no log is kept inside that note. */
  own: boolean;
}

export interface Session {
  title: string;
  /** What it's for. "" when you didn't say. */
  why: string;
  details: string;
  /** ISO. The daily line's start. */
  startedAt: string;
  /** ISO. The task line's start: later than startedAt once you change the task midway. */
  segmentStartedAt: string;
  target: Target | null;
  logToDaily: boolean;
  /** Every note this line links to. */
  visited: string[];
  dailyPath: string | null;
  /** The running lines, word for word, to find them again. */
  dailyLine: string | null;
  taskLine: string | null;
  /** Minutes before the last pause. */
  banked: number;
  pausedAt: string | null;
  remind: number;
  remindAt: string | null;
}

export interface Data {
  settings: Settings;
  session: Session | null;
}

const str = (x: unknown, or: string): string => (typeof x === "string" ? x : or);
const bool = (x: unknown, or: boolean): boolean => (typeof x === "boolean" ? x : or);
const int = (x: unknown, or: number, max: number): number => (typeof x === "number" && Number.isFinite(x) ? Math.min(max, Math.max(0, Math.round(x))) : or);
const date = (x: unknown): string | null => (typeof x === "string" && !Number.isNaN(Date.parse(x)) ? x : null);
const some = (x: unknown): string | null => (typeof x === "string" && x !== "" ? x : null);
const heading = (x: unknown, or: string): string => str(x, or).trim() || or;
export const isStyle = (x: unknown): x is PartStyle => typeof x === "string" && Object.prototype.hasOwnProperty.call(PART_STYLES, x);
export const parseSaveTo = (x: unknown): SaveTo => SAVE_TO.find((v) => v === x) ?? DEFAULTS.saveTo;
export const cleanTag = (s: string): string => s.trim().replace(/^#+/, "").replace(/\s+/g, "-");

function parsePlaceOf(raw: unknown, or: Place): Place {
  const r = isObj(raw) ? raw : {};
  return { heading: str(r["heading"], or.heading).trim(), tag: cleanTag(str(r["tag"], or.tag)) };
}

/** Saved data is untrusted: every field is checked. */
function parseSettings(raw: unknown): Settings {
  const r = isObj(raw) ? raw : {};
  const p = isObj(r["places"]) ? r["places"] : {};
  const d = DEFAULTS;
  const style = (k: "timeStyle" | "textStyle" | "durationStyle"): PartStyle => {
    const v = r[k];
    return isStyle(v) ? v : d[k];
  };
  return {
    dailyFolder: str(r["dailyFolder"], "").trim(),
    dailyFormat: str(r["dailyFormat"], "").trim(),
    dailyHeading: heading(r["dailyHeading"], d.dailyHeading),
    places: { activity: parsePlaceOf(p["activity"], d.places.activity), idea: parsePlaceOf(p["idea"], d.places.idea), thought: parsePlaceOf(p["thought"], d.places.thought), lesson: parsePlaceOf(p["lesson"], d.places.lesson) },
    taskHeading: heading(r["taskHeading"], d.taskHeading),
    syncTaskNotesTimeEntries: bool(r["syncTaskNotesTimeEntries"], d.syncTaskNotesTimeEntries),
    taskFolder: str(r["taskFolder"], "").trim(),
    lastTaskPath: str(r["lastTaskPath"], "").trim(),
    saveTo: parseSaveTo(r["saveTo"]),
    timeStyle: style("timeStyle"),
    textStyle: style("textStyle"),
    durationStyle: style("durationStyle"),
    customFormat: str(r["customFormat"], ""),
    minsField: bool(r["minsField"], d.minsField),
    bannerComputer: computerPlace({ place: r["bannerComputer"], version: r["bannerVersion"], chosen: r["bannerChosen"] }, d.bannerComputer),
    bannerVersion: PLACE_VERSION,
    // The old floating timer was switched off? Then the banner stays off there too.
    bannerPhone: parsePlace(r["bannerPhone"], r["mobileTimer"] === false ? "off" : d.bannerPhone),
    // An untouched old default moves to the new one, once. A number you chose stays.
    remind: r["remindVersion"] !== d.remindVersion && r["remind"] === 45 ? d.remind : int(r["remind"], d.remind, 480),
    remindVersion: d.remindVersion,
    frame: parseFrame(r["frame"]),
    bar: parseBar(r["bar"]),
    oneClock: bool(r["oneClock"], d.oneClock),
    offerTasks: bool(r["offerTasks"], d.offerTasks),
    offerAddTask: bool(r["offerAddTask"], d.offerAddTask),
    countInTask: bool(r["countInTask"], d.countInTask),
  };
}

const nameOf = (path: string): string => path.split("/").pop()?.replace(/\.md$/, "") ?? path;

/** Also reads a timer started by version 1.4. */
function parseSession(raw: unknown): Session | null {
  if (!isObj(raw)) return null;
  const startedAt = date(raw["startedAt"]);
  if (typeof raw["title"] !== "string" || startedAt === null) return null;
  const t = raw["target"];
  const path = isObj(t) ? some(t["path"]) : raw["logToTask"] === false ? null : some(raw["taskPath"]);
  const target: Target | null = path === null ? null : { path, title: isObj(t) ? str(t["title"], nameOf(path)) : nameOf(path), own: isObj(t) ? bool(t["own"], true) : true };
  const visited = raw["visited"];
  return {
    title: raw["title"],
    why: str(raw["why"], ""),
    details: str(raw["details"], ""),
    startedAt,
    segmentStartedAt: date(raw["segmentStartedAt"]) ?? startedAt,
    target,
    logToDaily: raw["logToDaily"] !== false || target === null,
    visited: Array.isArray(visited) ? visited.filter((v): v is string => typeof v === "string") : target ? [target.path] : [],
    dailyPath: some(raw["dailyPath"]),
    dailyLine: some(raw["dailyLine"]),
    taskLine: some(raw["taskLine"]),
    banked: int(raw["banked"], 0, 100_000),
    pausedAt: date(raw["pausedAt"]),
    remind: int(raw["remind"], 0, 480),
    remindAt: date(raw["remindAt"]),
  };
}

export function parseData(raw: unknown): Data {
  const r = isObj(raw) ? raw : {};
  return { settings: parseSettings(r["settings"]), session: parseSession(r["session"]) };
}
