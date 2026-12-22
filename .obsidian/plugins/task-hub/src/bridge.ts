import type { App } from "obsidian";

/**
 * The Work OS Logger plugin's public api (`plugin.api`), when it is installed and on. Everything is a local call
 * between two plugins in this vault; nothing goes over the network.
 */
export interface WorkOsApi {
  version: number;
  /** `intent` is the optional intention set at start (older Work OS versions leave it out). */
  current(): { path: string; title: string; label: string; start: number; intent?: string } | null;
  start(path: string | null, label: string): Promise<void>;
  stop(): Promise<void>;
  finish(path: string): Promise<boolean>;
  /** Work OS 4.14+: a task note from its template, not opened, no timer. Returns its path. */
  createTask?(name: string, project: string | null): Promise<string | null>;
  /** Work OS 4.14+: a project folder with all its parts, not opened. Returns the project's folder name. */
  createProject?(name: string): Promise<string | null>;
}

/** What is being timed now. */
export type Timing = NonNullable<ReturnType<WorkOsApi["current"]>>;

/** Fired by Work OS Logger whenever its timer starts, stops or changes. */
export const TIMER_EVENT = "work-os:timer";

interface PluginHost {
  plugins?: { getPlugin?: (id: string) => unknown };
}

function isApi(x: unknown): x is WorkOsApi {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return r["version"] === 1 && ["current", "start", "stop", "finish"].every((k) => typeof r[k] === "function");
}

/** The api if Work OS Logger is enabled and speaks version 1; otherwise null and the board works on its own. */
export function workOs(app: App): WorkOsApi | null {
  const plugin = (app as unknown as PluginHost).plugins?.getPlugin?.("work-os-logger");
  if (typeof plugin !== "object" || plugin === null || !("api" in plugin)) return null;
  const api: unknown = (plugin as { api: unknown }).api;
  return isApi(api) ? api : null;
}
