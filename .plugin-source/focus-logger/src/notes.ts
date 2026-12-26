import { TFile, moment, type App } from "obsidian";
import { taskHub, type HubTask } from "../../shared/api";
import { isObj, otherSettings } from "../../shared/daily";
import type { Settings, Target } from "./data";

/** Reading which notes are tasks, and TaskNotes' own time property. */

type Front = Record<string, unknown>;
const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

function front(app: App, file: TFile): Front {
  const fm: unknown = app.metadataCache.getFileCache(file)?.frontmatter;
  return isObj(fm) ? fm : {};
}

function taskNotes(app: App, s: Settings): { folder: string; tag: string } {
  const tn = otherSettings(app, "tasknotes");
  const folder = s.taskFolder || text(tn?.["tasksFolder"]);
  return { folder: folder.replace(/\/+$/, ""), tag: text(tn?.["taskTag"]).replace(/^#/, "") || "task" };
}

function isTask(app: App, s: Settings, file: TFile): boolean {
  const { folder, tag } = taskNotes(app, s);
  if (folder && file.path.startsWith(`${folder}/`)) return true;
  const t = front(app, file)["tags"];
  const tags: unknown[] = Array.isArray(t) ? t : typeof t === "string" ? t.split(/[,\s]+/) : [];
  return tags.some((x) => typeof x === "string" && x.replace(/^#/, "") === tag);
}

export function describeTasks(app: App, s: Settings): string {
  const { folder, tag } = taskNotes(app, s);
  return folder ? `${folder} (or tagged #${tag})` : `notes tagged #${tag}`;
}

export interface Choice {
  target: Target;
  /** "Task in Goals", "Project", "Note in 01_Journal": shown under the name. */
  about: string;
  icon: string;
}

/** Task Hub's open tasks first, then task notes, projects and every other note. */
export function choices(app: App, s: Settings): Choice[] {
  const hub: HubTask[] = s.offerTasks ? (taskHub(app)?.openTasks() ?? []) : [];
  const taken = new Set(hub.filter((t) => t.own).map((t) => t.path));
  const files = app.vault.getMarkdownFiles().filter((f) => !taken.has(f.path));
  const closed = (f: TFile): boolean => ["done", "completed", "cancelled", "canceled"].includes(text(front(app, f)["status"]).toLowerCase());
  const recent = (a: TFile, b: TFile): number => b.stat.mtime - a.stat.mtime;
  const note = (f: TFile, kind: string, icon: string): Choice => ({ target: { path: f.path, title: f.basename, own: true }, about: [kind, f.parent && f.parent.path !== "/" ? f.parent.path : ""].filter((x) => x !== "").join(" in "), icon });
  const tasks = files.filter((f) => isTask(app, s, f) && !closed(f)).sort(recent);
  const isTaskFile = new Set(tasks);
  const projects = files.filter((f) => !isTaskFile.has(f) && text(front(app, f)["type"]).toLowerCase() === "project" && !closed(f)).sort(recent);
  const isProject = new Set(projects);
  const rest = files.filter((f) => !isTaskFile.has(f) && !isProject.has(f)).sort((a, b) => a.path.localeCompare(b.path));
  return [
    ...hub.map((t): Choice => ({ target: { path: t.path, title: t.title, own: t.own }, about: `${t.own ? "Task" : "Checkbox"} in ${t.from}`, icon: t.own ? "file-text" : "square-check" })),
    ...tasks.map((f) => note(f, "Task", "file-text")),
    ...projects.map((f) => note(f, "Project", "folder")),
    ...rest.map((f) => note(f, "Note", "file")),
  ];
}

// ---------- the `timeEntries` property of the TaskNotes plugin ----------

async function editEntries(app: App, s: Settings, file: TFile, fn: (entries: Front[]) => void): Promise<void> {
  if (!s.syncTaskNotesTimeEntries || !isTask(app, s, file)) return;
  await app.fileManager.processFrontMatter(file, (fm: Front) => {
    const raw = fm["timeEntries"];
    const entries = Array.isArray(raw) ? raw.filter(isObj) : [];
    fn(entries);
    if (entries.length > 0) fm["timeEntries"] = entries;
  });
}

export const addEntry = (app: App, s: Settings, file: TFile, from: Date, to: Date | null, description: string): Promise<void> =>
  editEntries(app, s, file, (all) => {
    all.push({ startTime: moment(from).format(), ...(to ? { endTime: moment(to).format() } : {}), description });
  });

export const closeEntry = (app: App, s: Settings, file: TFile, from: Date, to: Date): Promise<void> =>
  editEntries(app, s, file, (all) => {
    const open = [...all].reverse().find((e) => typeof e["startTime"] === "string" && e["endTime"] === undefined);
    if (!open) return;
    open["startTime"] = moment(from).format();
    open["endTime"] = moment(to).format();
  });
