import { TFile, TFolder, debounce, parseFrontMatterTags, type App, type FrontMatterCache, type ListItemCache } from "obsidian";
import type { Project, Subtask, Task } from "./model";
import {
  cleanTitle, dateFrom, inlineField, isBlankTask, linkOnlyTarget, noteValueToStatus, parseCompletion, parseDue, parseEst, parsePriority,
  priorityFrom, symbolToStatus,
} from "./parse";
import { headingName, isIncluded, type TaskHubSettings } from "./settings";

export type IndexState = { status: "loading" } | { status: "error"; message: string } | { status: "ready" };

type Frontmatter = FrontMatterCache | undefined;

/** What task notes write when they belong to no project (Work OS writes "No project"). */
const NO_PROJECT_WORDS: ReadonlySet<string> = new Set(["", "no project", "none", "-", "{{project}}"]);

function fmGet(fm: Frontmatter, key: string): unknown {
  return fm ? (fm as Record<string, unknown>)[key] : undefined;
}

function fmTags(fm: Frontmatter): string[] {
  return (parseFrontMatterTags(fm ?? null) ?? []).map((t) => t.replace(/^#/, "").toLowerCase());
}

/** Links each checkbox to its nearest checkbox ancestor; returns the top-level ones. */
function buildTree(items: readonly ListItemCache[], lines: readonly string[], sectionAt: (line: number) => string): Subtask[] {
  const byLine = new Map<number, ListItemCache>();
  for (const i of items) byLine.set(i.position.start.line, i);
  const nodes = new Map<number, Subtask>();
  for (const i of items) {
    if (i.task === undefined) continue;
    const line = i.position.start.line;
    const raw = lines[line] ?? "";
    if (isBlankTask(raw)) continue; // an empty `- [ ]` left in a template
    nodes.set(line, { line, raw, text: cleanTitle(raw), status: symbolToStatus(i.task), section: sectionAt(line), children: [] });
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
  return roots;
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

  /**
   * `Projects/Foo/any/depth.md` → "Foo"; `Projects/Bar.md` → "Bar" (unless it is some other kind of note, such as an
   * index or the recurring-work list); a `type: project` note → its name.
   */
  private projectKeyFor(file: TFile): string | null {
    const root = this.settings().projectsFolder;
    const fm = this.app.metadataCache.getFileCache(file)?.frontmatter;
    if (root && file.path.startsWith(`${root}/`)) {
      const parts = file.path.slice(root.length + 1).split("/");
      if (parts.length > 1) return parts[0] ?? null;
      return this.isRootProject(file, fm) ? file.basename : null;
    }
    return this.isProjectNote(fm) ? file.basename : null;
  }

  /** A note straight inside the projects folder is a project if it says so, or if it is untyped and not an index. */
  private isRootProject(file: TFile, fm: Frontmatter): boolean {
    if (this.isProjectNote(fm)) return true;
    return fmGet(fm, "type") === undefined && !/index$/i.test(file.basename);
  }

  private linkDest(ref: string, source: string): TFile | null {
    const target = ref.replace(/^\[\[|\]\]$/g, "").split("|")[0]?.split("#")[0]?.trim() ?? "";
    return target ? this.app.metadataCache.getFirstLinkpathDest(target, source) : null;
  }

  /** `project:: [[X]]`, `project: "[[X]]"`, `projects: [...]` (TaskNotes) or plain text. "No project" means none. */
  private projectRef(value: unknown, source: string): string | null {
    const first = Array.isArray(value) ? (value.find((v): v is string => typeof v === "string") ?? null) : value;
    if (typeof first !== "string" || NO_PROJECT_WORDS.has(first.replace(/^\[\[|\]\]$/g, "").trim().toLowerCase())) return null;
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
    const s = this.settings();
    const type = fmGet(fm, "type");
    if (!isNote && typeof type === "string" && s.ignoreNoteTypes.includes(type.trim().toLowerCase())) return [];

    const lines = hasTasks ? (await this.app.vault.cachedRead(file)).split(/\r?\n/) : [];
    const fileProject = this.projectKeyFor(file);
    const routine = new Set(s.ignoreHeadings.map((h) => h.toLowerCase()));
    const headings = cache.headings ?? [];
    const sectionAt = (line: number): string => {
      let name = "";
      for (const h of headings) {
        if (h.position.start.line > line) break;
        name = h.heading;
      }
      return headingName(name);
    };
    const roots = buildTree(items, lines, sectionAt).filter((n) => {
      if (!isNote && routine.has(n.section.toLowerCase())) return false;
      // `- [ ] [[Task note]]`: the task note already has its own card
      const target = isNote ? null : linkOnlyTarget(n.raw);
      const dest = target ? this.app.metadataCache.getFirstLinkpathDest(target, file.path) : null;
      return !(dest && this.isTaskNote(this.app.metadataCache.getFileCache(dest)?.frontmatter));
    });
    if (!isNote && roots.length === 0) return [];

    if (isNote) {
      const title = fmGet(fm, "title");
      return [{
        kind: "note",
        id: file.path,
        path: file.path,
        title: typeof title === "string" && title.trim() ? title : file.basename,
        status: noteValueToStatus(fmGet(fm, "status")),
        priority: priorityFrom(fmGet(fm, "priority")),
        due: dateFrom(fmGet(fm, "due")),
        estMinutes: parseEst(fmGet(fm, "timeEstimate") ?? fmGet(fm, "estimate") ?? fmGet(fm, "est") ?? fmGet(fm, "est_mins")),
        project: this.projectRef(fmGet(fm, "project") ?? fmGet(fm, "projects"), file.path) ?? fileProject,
        completedOn: dateFrom(fmGet(fm, "completedDate") ?? fmGet(fm, "completed") ?? fmGet(fm, "done")),
        subtasks: roots,
        sourceName: file.basename,
        mtime: file.stat.mtime,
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
      estMinutes: parseEst(inlineField(n.raw, "est") ?? inlineField(n.raw, "estimate")),
      project: this.projectFromText(n.raw, file.path) ?? fileProject,
      completedOn: parseCompletion(n.raw),
      subtasks: n.children,
      sourceName: file.basename,
      mtime: file.stat.mtime,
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

  projects(): Project[] {
    const s = this.settings();
    const map = new Map<string, Project>();
    const ensure = (name: string, notePath: string | null): Project => {
      const found = map.get(name);
      if (found) {
        if (!found.notePath && notePath) found.notePath = notePath;
        return found;
      }
      const p: Project = { name, notePath, tasks: [] };
      map.set(name, p);
      return p;
    };

    const root = s.projectsFolder ? this.app.vault.getAbstractFileByPath(s.projectsFolder) : null;
    if (root instanceof TFolder) {
      for (const c of root.children) {
        if (!isIncluded(c.path, s)) continue;
        if (c instanceof TFolder) ensure(c.name, this.folderNote(c));
        else if (c instanceof TFile && c.extension === "md" && this.isRootProject(c, this.app.metadataCache.getFileCache(c)?.frontmatter)) ensure(c.basename, c.path);
      }
    }
    for (const f of this.app.vault.getMarkdownFiles()) {
      if (isIncluded(f.path, s) && this.isProjectNote(this.app.metadataCache.getFileCache(f)?.frontmatter)) {
        ensure(this.projectKeyFor(f) ?? f.basename, f.path);
      }
    }
    for (const t of this.tasks()) if (t.project) ensure(t.project, null).tasks.push(t);
    return [...map.values()];
  }
}
