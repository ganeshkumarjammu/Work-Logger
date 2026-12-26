import type { App } from "obsidian";
import type { Colours } from "./frame";
import { isObj, otherPlugin } from "./daily";

/** What Task Hub and Day Logger may ask of each other. Both live in the same app: nothing leaves the vault. */

export interface Running {
  label: string;
  paused: boolean;
}

/** A timer that can make room for the other one. */
export interface Clock {
  running(): Running | null;
  pause(): Promise<void>;
  resume(): Promise<void>;
  stop(): Promise<void>;
}

export interface HubTask {
  title: string;
  /** With ".md". */
  path: string;
  /** What it belongs to, to tell two alike apart. */
  from: string;
  /** true = the task has its own note, so a log can be kept inside it. */
  own: boolean;
}

export interface TimeSpent {
  task: Pick<HubTask, "path" | "title" | "own">;
  /** "YYYY-MM-DD HH:mm" */
  start: string;
  end: string;
  minutes: number;
  what: string;
}

/** A line in the phone's one menu. */
export interface HeaderEntry {
  title: string;
  icon: string;
  run: () => void;
}

export interface TaskHubApi extends Clock {
  version: 1;
  openTasks(): HubTask[];
  addTask(text: string): Promise<void>;
  /** The note new tasks go into. Older versions don't say. */
  inbox?: () => string;
  /** One choice of colours for both plugins. Older versions don't say. */
  colours?: () => Colours;
  /** It looks after the phone's top bar for both plugins: one button, or none. Older versions don't. */
  ownsHeader?: true;
  /** Adds the time to the task's total. Resolves to false when it isn't a task in Task Hub. */
  addTime(t: TimeSpent): Promise<boolean>;
}

export interface DayLoggerApi extends Clock {
  version: 1;
  /** What it adds to the phone's menu. Older versions don't say. */
  headerEntries?: () => HeaderEntry[];
}

const has = (x: Record<string, unknown>, names: readonly string[]): boolean => names.every((n) => typeof x[n] === "function");
const CLOCK = ["running", "pause", "resume", "stop"] as const;

function read(app: App, id: string, names: readonly string[]): unknown {
  const p = otherPlugin(app, id);
  const api = isObj(p) ? p["api"] : null;
  return isObj(api) && api["version"] === 1 && has(api, names) ? api : null;
}

/** null when it isn't installed, is switched off, or is too old. */
export const taskHub = (app: App): TaskHubApi | null => read(app, "task-hub", [...CLOCK, "openTasks", "addTask", "addTime"]) as TaskHubApi | null;
export const dayLogger = (app: App): DayLoggerApi | null => read(app, "focus-logger", CLOCK) as DayLoggerApi | null;
