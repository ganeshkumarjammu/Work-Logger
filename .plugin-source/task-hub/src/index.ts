import { TFile, TFolder, debounce, moment, parseFrontMatterTags, type App, type FrontMatterCache, type ListItemCache } from "obsidian";
import { cleanListName, type Goal, type Project, type Subtask, type Task } from "./model";
import {
  cleanTitle, dateFrom, inlineField, isBlankTask, isMoved, linkOnlyTarget, noteValueToStatus, parseCompletion, parseDays, parseDue, parseEst, parsePriority, parseScheduled, parseSpent,
  priorityFrom, symbolToStatus,
} from "./parse";
import { isIncluded, type TaskHubSettings } from "./settings";

export type IndexState = { status: "loading" } | { status: "error"; message: string } | { status: "ready" };

/** What task notes say when they belong to no project (Work OS writes "No project"). */
const NO_PROJECT: ReadonlySet<string> = new Set(["", "no project", "{{project}}"]);

/** Project statuses that mean "not now": kept off the main list, never lost. */
const PARKED = new Set(["someday", "waiting", "done", "dead"]);

type Frontmatter = FrontMatterCache | undefined;

function fmGet(fm: Frontmatter, key: string): unknown {
  return fm ? (fm as Record<string, unknown>)[key] : undefined;
}

function fmTags(fm: Frontmatter): string[] {
  return (parseFrontMatterTags(fm ?? null) ?? []).map((t) => t.replace(/^#/, "").toLowerCase());
}

const textOrNull = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const listName = (v: unknown): string | null => (typeof v === "string" ? cleanListName(v) || null : null);

/** Links each checkbox to its nearest checkbox ancestor; returns the top-level ones. */
function buildTree(items: readonly ListItemCache[], lines: readonly string[]): Subtask[] {
  const byLine = new Map<number, ListItemCache>();
  for (const i of items) byLine.set(i.position.start.line, i);
  const nodes = new Map<number, Subtask>();
  for (const i of items) {
    if (i.task === undefined || isMoved(i.task)) continue;
    const line = i.position.start.line;
    const raw = lines[line] ?? "";
    nodes.set(line, { line, raw, text: cleanTitle(raw), status: symbolToStatus(i.task), children: [] });
  }
  const roots: Subtask[] = [];
  for (const [line, node] of [...nodes].sort((a, b) => a[0] - b[0])) {
    let p = byLine.get(line)?.parent ?? -1;
    let parent: Subtask | undefined;
    while (p >= 0 && p < line) {
      parent = nodes.get(p);
      if (parent) break;
      p = byLine.get(p)?.parent ?? -1;
    }
    (parent ? parent.children : roots).push(node);
  }
  return dropBlanks(roots);
}

/** Removes empty template slots, unless real subtasks hang off them. */
function dropBlanks(nodes: readonly Subtask[]): Subtask[] {
  return nodes
    .map((n) => ({ ...n, children: dropBlanks(n.children) }))
    .filter((n) => n.children.length > 0 || !isBlankTask(n.raw));
}

export class TaskIndex {
  state: IndexState = { status: "loading" };
  private byFile = new Map<string, Task[]>();
  private readonly listeners = new Set<() => void>();
  private generation = 0;
  private readonly emitSoon = debounce(() => this.emitNow(), 150, true);

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emitNow(): void {
    for (const fn of this.listeners) fn();
  }

  /** Something the screens show changed, though no task did. */
  touch(): void {
    this.emitSoon();
  }

  tasks(): Task[] {
    return [...this.byFile.values()].flat();
  }

  async rebuild(): Promise<void> {
    const gen = ++this.generation;
    if (this.state.status !== "ready") {
      this.state = { status: "loading" };
      this.emitNow();
    }
    try {
      const s = this.settings();
      const next = new Map<string, Task[]>();
      const files = this.app.vault.getMarkdownFiles().filter((f) => isIncluded(f.path, s));
      await Promise.all(
        files.map(async (f) => {
          const tasks = await this.readFile(f);
          if (tasks.length > 0) next.set(f.path, tasks);
        }),
      );
      if (gen !== this.generation) return;
      this.byFile = next;
      this.state = { status: "ready" };
    } catch (err) {
      if (gen !== this.generation) return;
      this.state = { status: "error", message: err instanceof Error ? err.message : String(err) };
    }
    this.emitNow();
  }

  async update(file: TFile): Promise<void> {
    if (file.extension !== "md") return;
    if (!isIncluded(file.path, this.settings())) {
      this.remove(file.path);
      return;
    }
    const tasks = await this.readFile(file);
    if (tasks.length > 0) this.byFile.set(file.path, tasks);
    else this.byFile.delete(file.path);
    this.emitSoon();
  }

  remove(path: string): void {
    if (this.byFile.delete(path)) this.emitSoon();
  }

  // ---------- classification ----------

  private isProjectNote(fm: Frontmatter): boolean {
    const type = fmGet(fm, "type");
    if (typeof type === "string" && type.toLowerCase() === "project") return true;
    const tags = fmTags(fm);
    return tags.includes("project") || tags.includes("type/project");
  }

  private isTaskNote(fm: Frontmatter): boolean {
    if (this.isProjectNote(fm)) return false;
    const type = fmGet(fm, "type");
    if (typeof type === "string" && type.toLowerCase() === "task") return true;
    const tag = this.settings().taskNoteTag.toLowerCase();
    const tags = fmTags(fm);
    return (tag.length > 0 && tags.includes(tag)) || tags.includes("type/task");
  }

  /** `Projects/Foo/any/depth.md` → "Foo"; `Projects/Bar.md` → "Bar"; a `type: project` note → its name. */
  private projectKeyFor(file: TFile): string | null {
    const root = this.settings().projectsFolder;
    const loose = this.looseTasksFolder();
    if (loose && file.path.startsWith(`${loose}/`)) return null;
    if (root && file.path.startsWith(`${root}/`)) {
      const parts = file.path.slice(root.length + 1).split("/");
      return parts.length > 1 ? (parts[0] ?? null) : this.isRootProject(file) ? file.basename : null;
    }
    return this.isProjectNote(this.app.metadataCache.getFileCache(file)?.frontmatter) ? file.basename : null;
  }

  /** A note straight inside the projects folder is a project. Work OS keeps its index and recurring work there too: those aren't. */
  private isRootProject(file: TFile): boolean {
    if (this.settings().noteVocab !== "workos") return true;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    return this.isProjectNote(fm) || (fmGet(fm, "type") === undefined && !/index$/i.test(file.basename));
  }

  /** The line only links to a task note, which has its own card. */
  private pointsToTask(raw: string, source: string): boolean {
    const target = this.settings().noteVocab === "workos" ? linkOnlyTarget(raw) : null;
    const dest = target ? this.app.metadataCache.getFirstLinkpathDest(target, source) : null;
    return dest !== null && this.isTaskNote(this.app.metadataCache.getFileCache(dest)?.frontmatter);
  }

  /** The folder for task notes with no project. It holds tasks, so it is never a project itself. */
  private looseTasksFolder(): string {
    const s = this.settings();
    return s.tasksFolder || (s.projectsFolder ? `${s.projectsFolder}/Tasks` : "");
  }

  /** Days become minutes at your own free time per day, so a "2 days" task fits your real life, not an 8-hour one. */
  private time(value: unknown): { estMinutes: number | null; estDays: number | null } {
    const estDays = parseDays(value);
    return { estDays, estMinutes: estDays !== null ? Math.round(estDays * this.settings().dailyMinutes) : parseEst(value) };
  }

  private linkDest(ref: string, source: string): TFile | null {
    const target = ref.replace(/^\[\[|\]\]$/g, "").split("|")[0]?.split("#")[0]?.trim() ?? "";
    return target ? this.app.metadataCache.getFirstLinkpathDest(target, source) : null;
  }

  /** `project:: [[X]]`, `project: "[[X]]"`, `projects: [...]` (TaskNotes) or plain text. */
  private projectRef(value: unknown, source: string): string | null {
    const first = Array.isArray(value) ? (value.find((v): v is string => typeof v === "string") ?? null) : value;
    if (typeof first !== "string" || NO_PROJECT.has(first.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase())) return null;
    const dest = this.linkDest(first, source);
    if (dest) return this.projectKeyFor(dest) ?? dest.basename;
    return first.replace(/^\[\[|\]\]$/g, "").trim();
  }

  /** A task that links to a project note belongs to that project (handy in daily notes). */
  private projectFromText(raw: string, source: string): string | null {
    const explicit = inlineField(raw, "project");
    if (explicit) return this.projectRef(explicit, source);
    for (const m of raw.matchAll(/\[\[([^\]|#]+)/g)) {
      const dest = m[1] ? this.app.metadataCache.getFirstLinkpathDest(m[1], source) : null;
      const key = dest ? this.projectKeyFor(dest) : null;
      if (key) return key;
    }
    return null;
  }

  // ---------- reading ----------

  private async readFile(file: TFile): Promise<Task[]> {
    const cache = this.app.metadataCache.getFileCache(file);
    if (!cache) return [];
    const fm = cache.frontmatter;
    const items = cache.listItems ?? [];
    const hasTasks = items.some((i) => i.task !== undefined);
    const isNote = this.isTaskNote(fm);
    if (!isNote && !hasTasks) return [];
    // `tasks: false` = these boxes are a checklist to reuse, not things to finish.
    if (fmGet(fm, "tasks") === false) return [];
    const { ignoreHeadings, ignoreNoteTypes } = this.settings();
    const type = fmGet(fm, "type");
    if (!isNote && typeof type === "string" && ignoreNoteTypes.includes(type.trim().toLowerCase())) return [];

    const lines = hasTasks ? (await this.app.vault.cachedRead(file)).split(/\r?\n/) : [];
    const headings = cache.headings ?? [];
    const routine = (line: number): boolean => {
      const over = headings.filter((h) => h.position.start.line < line).pop();
      return over !== undefined && ignoreHeadings.includes(over.heading.trim().toLowerCase());
    };
    const roots = buildTree(items, lines).filter((n) => isNote || (!(ignoreHeadings.length > 0 && routine(n.line)) && !this.pointsToTask(n.raw, file.path)));
    const fileProject = this.projectKeyFor(file);
    const nameDate = dateFrom(file.basename);
    const edited = moment(file.stat.mtime).format("YYYY-MM-DD");

    if (isNote) {
      const title = fmGet(fm, "title");
      return [{
        kind: "note",
        id: file.path,
        path: file.path,
        title: typeof title === "string" && title.trim() ? title : file.basename,
        status: noteValueToStatus(fmGet(fm, "status")),
        priority: priorityFrom(fmGet(fm, "priority")),
        due: dateFrom(fmGet(fm, "due") ?? fmGet(fm, "deadline")),
        scheduled: dateFrom(fmGet(fm, "scheduled")),
        ...this.time(fmGet(fm, "timeEstimate") ?? fmGet(fm, "estimate") ?? fmGet(fm, "est") ?? fmGet(fm, "est_mins")),
        spentMinutes: parseEst(fmGet(fm, "spent") ?? fmGet(fm, "actual_mins")),
        list: listName(fmGet(fm, "list")),
        why: textOrNull(fmGet(fm, "why")),
        project: this.projectRef(fmGet(fm, "project") ?? fmGet(fm, "projects"), file.path) ?? fileProject,
        completedOn: dateFrom(fmGet(fm, "completedDate") ?? fmGet(fm, "completed") ?? fmGet(fm, "done")),
        subtasks: roots,
        sourceName: file.basename,
        mtime: file.stat.mtime,
        bornOn: nameDate ?? dateFrom(fmGet(fm, "created") ?? fmGet(fm, "dateCreated")) ?? edited,
      }];
    }

    return roots.map((n): Task => ({
      kind: "inline",
      id: `${file.path}::${n.line}`,
      path: file.path,
      line: n.line,
      raw: n.raw,
      title: n.text,
      status: n.status,
      priority: parsePriority(n.raw),
      due: parseDue(n.raw),
      scheduled: parseScheduled(n.raw),
      ...this.time(inlineField(n.raw, "est") ?? inlineField(n.raw, "estimate")),
      spentMinutes: parseSpent(n.raw),
      list: listName(inlineField(n.raw, "list")),
      why: textOrNull(inlineField(n.raw, "why")),
      project: this.projectFromText(n.raw, file.path) ?? fileProject,
      completedOn: parseCompletion(n.raw),
      subtasks: n.children,
      sourceName: file.basename,
      mtime: file.stat.mtime,
      bornOn: nameDate ?? edited,
    }));
  }

  // ---------- projects ----------

  private folderNote(folder: TFolder): string | null {
    let fallback: string | null = null;
    for (const c of folder.children) {
      if (!(c instanceof TFile) || c.extension !== "md") continue;
      if (c.basename === folder.name) return c.path;
      if (!fallback && this.isProjectNote(this.app.metadataCache.getFileCache(c)?.frontmatter)) fallback = c.path;
    }
    return fallback;
  }

  /** Goals still being worked on. */
  goals(): Goal[] {
    const out: Goal[] = [];
    for (const f of this.app.vault.getMarkdownFiles()) {
      const fm = this.app.metadataCache.getFileCache(f)?.frontmatter;
      const type = fmGet(fm, "type");
      if (typeof type !== "string" || type.toLowerCase() !== "goal" || !isIncluded(f.path, this.settings())) continue;
      const status = fmGet(fm, "status");
      if (typeof status === "string" && PARKED.has(status.trim().toLowerCase())) continue;
      out.push({ title: f.basename.replace(/^G - /, "").replace(/\s*\(by [^)]*\)$/, ""), path: f.path, deadline: dateFrom(fmGet(fm, "deadline") ?? fmGet(fm, "due")) });
    }
    return out;
  }

  projects(): Project[] {
    const s = this.settings();
    const map = new Map<string, Project>();
    const ensure = (name: string, notePath: string | null): Project => {
      const found = map.get(name);
      if (found) {
        if (!found.notePath && notePath) found.notePath = notePath;
        return found;
      }
      const p: Project = { name, notePath, deadline: null, parked: false, tasks: [] };
      map.set(name, p);
      return p;
    };

    const root = s.projectsFolder ? this.app.vault.getAbstractFileByPath(s.projectsFolder) : null;
    if (root instanceof TFolder) {
      const loose = this.looseTasksFolder();
      for (const c of root.children) {
        if (!isIncluded(c.path, s) || c.path === loose) continue;
        if (c instanceof TFolder) ensure(c.name, this.folderNote(c));
        else if (c instanceof TFile && c.extension === "md" && this.isRootProject(c)) ensure(c.basename, c.path);
      }
    }
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (isIncluded(f.path, s) && this.isProjectNote(this.app.metadataCache.getFileCache(f)?.frontmatter)) {
        ensure(this.projectKeyFor(f) ?? f.basename, f.path);
      }
    }
    for (const t of this.tasks()) if (t.project) ensure(t.project, null).tasks.push(t);
    for (const p of map.values()) {
      const note = p.notePath ? this.app.vault.getAbstractFileByPath(p.notePath) : null;
      const fm = note instanceof TFile ? this.app.metadataCache.getFileCache(note)?.frontmatter : undefined;
      p.deadline = dateFrom(fmGet(fm, "deadline") ?? fmGet(fm, "due"));
      const status = fmGet(fm, "status");
      p.parked = typeof status === "string" && PARKED.has(status.trim().toLowerCase());
    }
    return [...map.values()];
  }
}
