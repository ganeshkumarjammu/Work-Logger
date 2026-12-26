import { Notice, type App, type EventRef } from "obsidian";
import type { Clock, Running } from "./api";
import { isObj, otherPlugin } from "./daily";

/** The Work OS Logger plugin, when it's in the same vault. Local calls between plugins: nothing leaves the vault. */

interface Timing {
  path: string;
  title: string;
  label: string;
}

interface WorkOsApi {
  current(): Timing | null;
  start(path: string | null, label: string): Promise<void>;
  stop(): Promise<void>;
  finish(path: string): Promise<boolean>;
  createTask?: (name: string, project: string | null) => Promise<string | null>;
  createProject?: (name: string) => Promise<string | null>;
}

const ID = "work-os-logger";
const NEEDS = ["current", "start", "stop", "finish"] as const;

/** null when it isn't installed, is switched off, or speaks another version. */
export function workOs(app: App): WorkOsApi | null {
  const p = otherPlugin(app, ID);
  const api = isObj(p) ? p["api"] : null;
  return isObj(api) && api["version"] === 1 && NEEDS.every((n) => typeof api[n] === "function") ? (api as unknown as WorkOsApi) : null;
}

export interface WorkOsVault {
  projects: string;
  tasks: string;
  /** Templates, the archive and its own pages: their checkboxes aren't tasks. */
  others: string[];
  logHeading: string;
}

/** How Work OS is set up here, for a first start. Only folders that really exist are passed on. */
export function workOsVault(app: App): WorkOsVault | null {
  if (!workOs(app)) return null;
  const { folders, logHeading } = settingsOf(app);
  const there = (key: string): string => {
    const v = folders[key];
    return typeof v === "string" && v !== "" && app.vault.getAbstractFileByPath(v) !== null ? v : "";
  };
  return { projects: there("projects"), tasks: there("tasks"), others: ["templates", "archive", "system"].map(there).filter((x) => x !== ""), logHeading };
}

function settingsOf(app: App): { folders: Record<string, unknown>; logHeading: string } {
  const p = otherPlugin(app, ID);
  const store = isObj(p) ? p["store"] : null;
  const settings = isObj(store) && isObj(store["settings"]) ? store["settings"] : {};
  const heading = settings["logHeading"];
  return { folders: isObj(settings["folders"]) ? settings["folders"] : {}, logHeading: typeof heading === "string" && heading.trim() !== "" ? heading : "## Time Log" };
}

/** Work OS makes tasks and projects in its own folders. Only ask it to when they are the folders you gave this plugin. */
export function workOsFiles(app: App, projectsFolder: string, tasksFolder: string): WorkOsApi | null {
  const { folders } = settingsOf(app);
  return folders["projects"] === projectsFolder && folders["tasks"] === tasksFolder ? workOs(app) : null;
}

const labelOf = (t: Timing): string => (t.label ? `${t.title}: ${t.label}` : t.title);

/** Its timer has no pause: pausing stops and saves it, resuming starts it again on the same thing. */
export class WorkOsClock implements Clock {
  private paused: Timing | null = null;

  constructor(private readonly app: App) {}

  running(): Running | null {
    const now = workOs(this.app)?.current() ?? null;
    if (now) return { label: labelOf(now), paused: false };
    return this.paused ? { label: labelOf(this.paused), paused: true } : null;
  }

  async pause(): Promise<void> {
    const now = workOs(this.app)?.current() ?? null;
    await this.stop();
    this.paused = now;
  }

  async stop(): Promise<void> {
    this.paused = null;
    await workOs(this.app)?.stop();
    await this.stopped();
  }

  async resume(): Promise<void> {
    const t = this.paused;
    this.paused = null;
    // With no task note it was timing the daily note, which only its label describes.
    if (t) await workOs(this.app)?.start(t.path || null, t.label);
  }

  /** Stopping may ask you a question first. Wait for the answer, so two timers never count the same minute. */
  private async stopped(): Promise<void> {
    for (let i = 0; i < 600; i++) {
      if (!workOs(this.app)?.current()) return;
      await new Promise((r) => window.setTimeout(r, 200));
    }
    throw new Error("Work OS Logger's timer is still running. Stop it there first.");
  }
}

/** Its timer was started while ours runs: ours makes room. */
export function whenWorkOsStarts(app: App, makeRoom: () => string | null): EventRef {
  const on = app.workspace.on.bind(app.workspace) as (name: string, fn: () => void) => EventRef;
  return on("work-os:timer", () => {
    if (!workOs(app)?.current()) return;
    const paused = makeRoom();
    if (paused !== null) new Notice(`Paused: ${paused}. Work OS Logger's timer started.`);
  });
}
