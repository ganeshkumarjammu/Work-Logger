import { Keymap, Menu, Notice, moment, setIcon, type PaneType } from "obsidian";
import type { Timing } from "./bridge";
import { ConfirmModal } from "./confirm";
import type TaskHubPlugin from "./main";
import {
  PRIORITIES, PRIORITY_CYCLE, STATUSES, STATUS_ORDER, countSubtasks,
  type Priority, type Project, type StatusKey, type Subtask, type Task,
} from "./model";
import { formatEst } from "./parse";

export const ALL = "__all";
export const NO_PROJECT = "__none";
const PAGE = 40;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** What the pane needs from the view around it. */
export interface PaneHost {
  readonly plugin: TaskHubPlugin;
  rerender(): void;
  /** Focus the element with this data-fk after the next render. */
  focusAfterRender(key: string): void;
  query(): string;
  timing(): Timing | null;
  isTiming(t: Task, cur: Timing | null): boolean;
  startTask(t: Task): Promise<void>;
  changeStatus(t: Task, next: StatusKey): Promise<void>;
  openAt(path: string, line: number, pane: PaneType | boolean): Promise<void>;
  showOnBoard(project: string): void;
}

/** The groups a project's tasks are listed in, most urgent first. Done and cancelled fold away. */
const GROUPS = [
  { key: "now", label: "Do now", statuses: ["now"] },
  { key: "doing", label: "In progress", statuses: ["doing"] },
  { key: "open", label: "Open", statuses: ["open"] },
  { key: "closed", label: "Done and cancelled", statuses: ["done", "cancelled"] },
] as const satisfies readonly { key: string; label: string; statuses: readonly StatusKey[] }[];
type GroupKey = (typeof GROUPS)[number]["key"];

/** A step's place in its note, the key for the "add a step inside" form and its draft. */
const stepKey = (path: string, line: number): string => `${path}::${line}`;

const dayFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const formatDay = (iso: string): string => dayFmt.format(new Date(`${iso}T00:00:00`));
const elapsed = (start: number): string => formatEst(Math.max(0, Math.floor((Date.now() - start) / 60000)));

function byPriorityThenDue(a: Task, b: Task): number {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}

const isLive = (t: Task): boolean => t.status !== "done" && t.status !== "cancelled";

function stepText(nodes: readonly Subtask[]): string {
  return nodes.map((n) => `${n.text} ${stepText(n.children)}`).join(" ");
}

/**
 * Tasks: projects down the side, the chosen project's tasks in the middle, and a task's steps (subtasks) right under it
 * when it is clicked. Projects, tasks and steps can all be added here; every change is written into the notes.
 */
export class TasksPane {
  private selected = ALL;
  private readonly expanded = new Set<string>();
  private readonly limits = new Map<GroupKey, number>();
  private showClosed = false;
  private addingProject = false;
  /** The step (path::line) whose "add a step inside" form is open. */
  private addingUnder: string | null = null;
  private asNote = false;
  private priority: Priority = "none";
  private due = "";
  /** Typed text survives re-renders (a note changing elsewhere redraws the pane). */
  private readonly drafts = new Map<string, string>();
  private readonly errors = new Map<string, string>();
  private readonly busy = new Set<string>();
  private uid = 0;

  constructor(private readonly host: PaneHost) {}

  select(project: string): void {
    this.selected = project;
    this.limits.clear();
  }

  render(root: HTMLElement, projects: readonly Project[], tasks: readonly Task[]): void {
    this.uid = 0;
    const known = new Set(projects.map((p) => p.name));
    if (this.selected !== ALL && this.selected !== NO_PROJECT && !known.has(this.selected)) this.selected = ALL;

    const sorted = [...projects].sort((a, b) => b.tasks.filter(isLive).length - a.tasks.filter(isLive).length || a.name.localeCompare(b.name));
    const wrap = root.createDiv({ cls: "th-tp" });
    this.renderSide(wrap, sorted, tasks);
    this.renderMain(wrap, sorted, tasks);
  }

  // ---------- projects (side) ----------

  private scope(tasks: readonly Task[], projects: readonly Project[]): { title: string; project: Project | null; tasks: Task[] } {
    if (this.selected === ALL) return { title: "All tasks", project: null, tasks: [...tasks] };
    if (this.selected === NO_PROJECT) return { title: "Not in a project", project: null, tasks: tasks.filter((t) => t.project === null) };
    const p = projects.find((x) => x.name === this.selected) ?? null;
    return { title: this.selected, project: p, tasks: p ? [...p.tasks] : [] };
  }

  private renderSide(wrap: HTMLElement, projects: readonly Project[], tasks: readonly Task[]): void {
    const side = wrap.createEl("nav", { cls: "th-tp-side", attr: { "aria-label": "Projects" } });
    side.createEl("h3", { cls: "th-tp-side-h", text: "Projects" });
    const list = side.createEl("ul", { cls: "th-tp-plist" });

    const item = (key: string, label: string, count: number, icon: string): void => {
      const li = list.createEl("li");
      const b = li.createEl("button", {
        cls: "th-tp-proj",
        attr: { "data-fk": `tp-proj-${key}`, ...(this.selected === key ? { "aria-current": "true" } : {}) },
      });
      setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ cls: "th-tp-proj-name", text: label });
      b.createSpan({ cls: "th-count", text: String(count), attr: { "aria-label": `${count} open` } });
      b.addEventListener("click", () => {
        this.select(key);
        this.addingUnder = null;
        this.host.rerender();
      });
    };

    item(ALL, "All tasks", tasks.filter(isLive).length, "list-checks");
    item(NO_PROJECT, "Not in a project", tasks.filter((t) => t.project === null && isLive(t)).length, "inbox");
    for (const p of projects) item(p.name, p.name, p.tasks.filter(isLive).length, "folder");

    if (this.addingProject) this.renderProjectForm(side);
    else {
      const add = side.createEl("button", { cls: "th-btn th-tp-newproj-btn", attr: { "data-fk": "tp-newproj-open" } });
      setIcon(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "folder-plus");
      add.createSpan({ text: "New project" });
      add.addEventListener("click", () => {
        this.addingProject = true;
        this.host.focusAfterRender("tp-newproj");
        this.host.rerender();
      });
    }
  }

  private renderProjectForm(side: HTMLElement): void {
    const key = "tp-newproj";
    const form = side.createEl("form", { cls: "th-tp-form th-tp-newproj" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-tp-form-label", text: "Project name" });
    const input = this.draftInput(label, key, "Team offsite…");
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    const row = form.createDiv({ cls: "th-tp-form-row" });
    const ok = row.createEl("button", { type: "submit", cls: "mod-cta th-btn", text: "Create" });
    ok.disabled = this.busy.has(key);
    const cancel = row.createEl("button", { type: "button", cls: "th-btn", text: "Cancel" });
    const close = (): void => {
      this.addingProject = false;
      this.drafts.delete(key);
      this.errors.delete(key);
      this.host.focusAfterRender("tp-newproj-open");
      this.host.rerender();
    };
    cancel.addEventListener("click", close);
    input.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const name = input.value.trim();
      if (!name) return this.fail(key, "Give the project a name.");
      void this.run(key, async () => {
        const created = await this.host.plugin.writer.createProject(name);
        if (!created) throw new Error("That name has no letters or numbers left once cleaned up.");
        this.addingProject = false;
        this.select(created);
        this.host.focusAfterRender("tp-add");
      });
    });
  }

  // ---------- tasks (main) ----------

  private renderMain(wrap: HTMLElement, projects: readonly Project[], all: readonly Task[]): void {
    const scope = this.scope(all, projects);
    const main = wrap.createEl("section", { cls: "th-tp-main", attr: { "aria-labelledby": "th-tp-title" } });

    // narrow panes: the side list folds into this picker
    const picker = main.createEl("label", { cls: "th-field th-tp-picker" });
    picker.createSpan({ text: "Project", cls: "th-sr-only" });
    const ps = picker.createEl("select", { attr: { "data-fk": "tp-picker" } });
    ps.createEl("option", { value: ALL, text: "All tasks" });
    ps.createEl("option", { value: NO_PROJECT, text: "Not in a project" });
    for (const p of projects) ps.createEl("option", { value: p.name, text: p.name });
    ps.value = this.selected;
    ps.addEventListener("change", () => {
      this.select(ps.value);
      this.host.rerender();
    });

    this.renderHead(main, scope.title, scope.project, scope.tasks);
    this.renderAddTask(main, scope.project);

    const q = this.host.query().trim().toLowerCase();
    const visible = q ? scope.tasks.filter((t) => `${t.title} ${t.sourceName} ${t.project ?? ""} ${stepText(t.subtasks)}`.toLowerCase().includes(q)) : scope.tasks;

    if (scope.tasks.length === 0) {
      main.createEl("p", { cls: "th-empty th-tp-empty", text: scope.project ? `No tasks in ${scope.title} yet. Add the first one above.` : "No tasks here yet. Add one above." });
      return;
    }
    if (visible.length === 0) {
      main.createEl("p", { cls: "th-empty th-tp-empty", text: `Nothing matches “${this.host.query().trim()}”.` });
      return;
    }

    const cur = this.host.timing();
    for (const g of GROUPS) {
      const statuses: readonly StatusKey[] = g.statuses;
      const items = visible.filter((t) => statuses.includes(t.status));
      if (items.length === 0) continue;
      items.sort(g.key === "closed" ? (a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || b.mtime - a.mtime : byPriorityThenDue);
      const section = main.createEl("section", { cls: `th-tp-group th-tp-group-${g.key}` });
      const headId = `th-tp-g-${g.key}`;
      if (g.key === "closed") {
        const h = section.createEl("h4", { cls: "th-tp-group-h" });
        const toggle = h.createEl("button", { cls: "th-tp-fold", attr: { "aria-expanded": String(this.showClosed), "data-fk": "tp-closed" } });
        setIcon(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), this.showClosed ? "chevron-down" : "chevron-right");
        toggle.createSpan({ text: g.label });
        toggle.createSpan({ cls: "th-count", text: String(items.length) });
        toggle.addEventListener("click", () => {
          this.showClosed = !this.showClosed;
          this.host.rerender();
        });
        if (!this.showClosed) continue;
      } else {
        const h = section.createEl("h4", { cls: "th-tp-group-h", attr: { id: headId } });
        h.createSpan({ text: g.label });
        h.createSpan({ cls: "th-count", text: String(items.length) });
      }
      const limit = this.limits.get(g.key) ?? PAGE;
      const ul = section.createEl("ul", { cls: "th-tp-tasks", attr: g.key === "closed" ? { "aria-label": g.label } : { "aria-labelledby": headId } });
      for (const t of items.slice(0, limit)) this.renderTask(ul, t, scope.project === null && this.selected === ALL, cur);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-more", text: `Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `tp-more-${g.key}` } });
        more.addEventListener("click", () => {
          this.limits.set(g.key, limit + PAGE);
          this.host.rerender();
        });
      }
    }
  }

  private renderHead(main: HTMLElement, title: string, project: Project | null, tasks: readonly Task[]): void {
    const head = main.createDiv({ cls: "th-tp-head" });
    const titles = head.createDiv({ cls: "th-tp-head-text" });
    titles.createEl("h3", { attr: { id: "th-tp-title" }, text: title });
    const live = tasks.filter((t) => t.status !== "cancelled");
    const done = live.filter((t) => t.status === "done").length;
    const open = live.length - done;
    titles.createEl("p", { cls: "th-tp-counts", text: live.length === 0 ? "No tasks yet" : `${open} to do · ${done} done` });
    if (live.length > 0) {
      const bar = titles.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${title} progress`, "aria-valuemin": "0", "aria-valuemax": String(live.length), "aria-valuenow": String(done) } });
      bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round((done / live.length) * 100)}%`;
    }
    const actions = head.createDiv({ cls: "th-tp-head-actions" });
    const notePath = project?.notePath;
    if (notePath) {
      const open = actions.createEl("button", { cls: "th-btn", attr: { "data-fk": "tp-open-project" } });
      setIcon(open.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "file-text");
      open.createSpan({ text: "Open project note" });
      open.addEventListener("click", (e: MouseEvent) => void this.host.openAt(notePath, -1, Keymap.isModEvent(e)));
    }
    const board = actions.createEl("button", { cls: "th-btn", attr: { "data-fk": "tp-board" } });
    setIcon(board.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "kanban");
    board.createSpan({ text: "On the board" });
    board.addEventListener("click", () => this.host.showOnBoard(this.selected));
  }

  private renderAddTask(main: HTMLElement, project: Project | null): void {
    const key = "tp-add";
    const s = this.host.plugin.settings;
    const wos = this.host.plugin.workOs();
    const form = main.createEl("form", { cls: "th-tp-form th-tp-addtask" });
    const label = form.createEl("label", { cls: "th-tp-form-field th-tp-addtask-text" });
    label.createSpan({ cls: "th-sr-only", text: project ? `New task in ${project.name}` : "New task" });
    const input = this.draftInput(label, key, project ? `Add a task to ${project.name}…` : "Add a task…");

    const opts = form.createDiv({ cls: "th-tp-form-row" });
    const pri = opts.createEl("label", { cls: "th-field" });
    pri.createSpan({ cls: "th-sr-only", text: "Priority" });
    const prs = pri.createEl("select", { attr: { name: "priority", "data-fk": "tp-add-pri" } });
    for (const p of PRIORITY_CYCLE) prs.createEl("option", { value: p, text: p === "none" ? "No priority" : `${PRIORITIES[p].emoji} ${PRIORITIES[p].label}` });
    prs.value = this.priority;
    prs.addEventListener("change", () => {
      this.priority = PRIORITY_CYCLE.find((p) => p === prs.value) ?? "none";
    });

    const due = opts.createEl("label", { cls: "th-field th-tp-due" });
    due.createSpan({ cls: "th-tp-form-label", text: "Due" });
    const dueInput = due.createEl("input", { type: "date", attr: { name: "due", "data-fk": "tp-add-due" } });
    dueInput.value = this.due;
    dueInput.addEventListener("change", () => {
      this.due = dueInput.value;
    });

    const note = opts.createEl("label", { cls: "th-tp-check" });
    const noteBox = note.createEl("input", { type: "checkbox", attr: { name: "as-note", "data-fk": "tp-add-note", "aria-describedby": "th-tp-add-where" } });
    noteBox.checked = this.asNote;
    note.createSpan({ text: "Own task note" });
    noteBox.addEventListener("change", () => {
      this.asNote = noteBox.checked;
      this.host.rerender();
    });

    const submit = opts.createEl("button", { type: "submit", cls: "mod-cta th-btn", attr: { "data-fk": "tp-add-submit" } });
    setIcon(submit.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    submit.createSpan({ text: "Add task" });
    submit.disabled = this.busy.has(key);

    const inbox = s.inboxFile.replace(/\.md$/, "");
    const where = this.asNote
      ? project ? `Gets its own note in ${project.name}/Tasks${wos?.createTask ? ", from your Task Note template" : ""}.` : `Gets its own note next to ${inbox}.`
      : project?.notePath ? `Added to the Tasks list in ${project.name}.` : `Added to ${inbox}${s.inboxHeading ? ` under ${s.inboxHeading.replace(/^#+\s*/, "")}` : ""}${project ? `, tagged ${project.name}` : ""}.`;
    form.createEl("p", { cls: "th-tp-hint", text: where, attr: { id: "th-tp-add-where" } });
    const err = this.errorLine(form, key);
    input.setAttr("aria-describedby", err ? `${err} th-tp-add-where` : "th-tp-add-where");

    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the task first.");
      const dueValue = DATE.test(this.due) ? this.due : null;
      void this.run(key, async () => {
        await this.host.plugin.writer.createTask({ text, priority: this.priority, due: dueValue, project, asNote: this.asNote });
        this.priority = "none";
        this.due = "";
        this.host.focusAfterRender(key);
      });
    });
  }

  private renderTask(ul: HTMLElement, task: Task, showProject: boolean, cur: Timing | null): void {
    const timing = this.host.isTiming(task, cur);
    const open = this.expanded.has(task.id);
    const bodyId = `th-tp-body-${this.uid++}`;
    const li = ul.createEl("li", { cls: `th-row th-pri-${task.priority} is-${task.status}${timing ? " is-timing" : ""}${open ? " is-expanded" : ""}` });
    const line = li.createDiv({ cls: "th-row-line" });

    const check = line.createEl("input", {
      type: "checkbox",
      cls: "th-check",
      attr: { "aria-label": `Mark “${task.title}” ${task.status === "done" ? "not done" : "done"}`, "data-fk": `tp-check-${task.id}` },
    });
    check.checked = task.status === "done";
    check.addEventListener("change", () => void this.host.changeStatus(task, check.checked ? "done" : "open"));

    const prog = countSubtasks(task.subtasks);
    const toggle = line.createEl("button", {
      cls: "th-row-toggle",
      attr: { "aria-expanded": String(open), "aria-controls": bodyId, "data-fk": `tp-open-${task.id}` },
    });
    setIcon(toggle.createSpan({ cls: "th-icon th-row-chev", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
    if (task.kind === "note") setIcon(toggle.createSpan({ cls: "th-icon th-note-icon", attr: { "aria-label": "Task note" } }), "file-text");
    toggle.createSpan({ cls: "th-row-title", text: task.title });
    if (prog.total > 0) toggle.createSpan({ cls: "th-row-prog", text: `${prog.done}/${prog.total}`, attr: { "aria-label": `${prog.done} of ${prog.total} steps done` } });
    toggle.addEventListener("click", () => {
      if (open) this.expanded.delete(task.id);
      else this.expanded.add(task.id);
      this.host.rerender();
    });

    const meta = line.createDiv({ cls: "th-meta th-row-meta" });
    if (timing && cur) meta.createSpan({ cls: "th-chip th-chip-timing", text: `Timing · ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
    if (task.status === "now" || task.status === "doing" || task.status === "cancelled") {
      // the group heading says it too, but in "All tasks" search results the word helps
      meta.createSpan({ cls: `th-tag th-tag-${task.status}`, text: STATUSES[task.status].label });
    }
    if (task.priority !== "none") meta.createSpan({ cls: `th-chip th-chip-pri th-pri-${task.priority}`, text: PRIORITIES[task.priority].label });
    if (task.due) {
      const today = moment().format("YYYY-MM-DD");
      const overdue = task.due < today && isLive(task);
      meta.createSpan({ cls: `th-chip${overdue ? " th-chip-overdue" : ""}`, text: overdue ? `Overdue · ${formatDay(task.due)}` : task.due === today ? "Due today" : `Due ${formatDay(task.due)}` });
    }
    if (task.estMinutes) meta.createSpan({ cls: "th-chip", text: `⏱ ${formatEst(task.estMinutes)}` });
    if (showProject && task.project) meta.createSpan({ cls: "th-chip th-chip-project", text: task.project });

    const actions = line.createDiv({ cls: "th-row-actions" });
    const wos = this.host.plugin.workOs();
    if (wos && isLive(task)) {
      const play = actions.createEl("button", {
        cls: `th-btn th-icon-btn th-play${timing ? " is-on" : ""}`,
        attr: { "aria-label": timing ? `Stop the timer on ${task.title}` : `Start the timer on ${task.title}`, "data-fk": `tp-play-${task.id}` },
      });
      setIcon(play, timing ? "square" : "play");
      play.addEventListener("click", () => void (timing ? wos.stop() : this.host.startTask(task)));
    }
    const more = actions.createEl("button", { cls: "th-btn th-icon-btn", attr: { "aria-label": `More for ${task.title}`, "aria-haspopup": "menu", "data-fk": `tp-more-${task.id}` } });
    setIcon(more, "more-horizontal");
    more.addEventListener("click", () => this.taskMenu(more, task));

    if (!open) return;
    const body = li.createDiv({ cls: "th-row-body", attr: { id: bodyId } });
    if (task.subtasks.length === 0) body.createEl("p", { cls: "th-tp-hint", text: "No steps yet. Break it down: the first step should take under 10 minutes." });
    else if (task.kind === "note") this.renderNoteSteps(body, task);
    else this.renderSteps(body, task.path, task.subtasks, task.title);
    this.renderAddStep(body, task);
  }

  /** A task note's checkboxes, under the headings they sit in (Understand, Plan, Check…). */
  private renderNoteSteps(body: HTMLElement, task: Task): void {
    const bySection = new Map<string, Subtask[]>();
    for (const n of task.subtasks) {
      const list = bySection.get(n.section) ?? [];
      list.push(n);
      bySection.set(n.section, list);
    }
    for (const [section, nodes] of bySection) {
      if (section) body.createEl("p", { cls: "th-tp-section", text: section });
      this.renderSteps(body, task.path, nodes, section || task.title);
    }
  }

  private renderSteps(parent: HTMLElement, path: string, nodes: readonly Subtask[], under: string): void {
    const ul = parent.createEl("ul", { cls: "th-steps", attr: { "aria-label": `Steps of ${under}` } });
    for (const n of nodes) {
      const key = stepKey(path, n.line);
      const li = ul.createEl("li", { cls: `th-step is-${n.status}` });
      const row = li.createDiv({ cls: "th-step-line" });
      const id = `th-tp-step-${this.uid++}`;
      const cb = row.createEl("input", { type: "checkbox", attr: { id, "data-fk": `tp-step-${key}` } });
      cb.checked = n.status === "done";
      cb.addEventListener("change", () => void this.host.plugin.writer.setSubtaskStatus(path, n.line, n.raw, cb.checked ? "done" : "open"));
      row.createEl("label", { cls: "th-step-text", text: n.text, attr: { for: id } });
      if (n.status === "now" || n.status === "doing" || n.status === "cancelled") row.createSpan({ cls: `th-tag th-tag-${n.status}`, text: STATUSES[n.status].label });
      const more = row.createEl("button", { cls: "th-btn th-icon-btn th-step-more", attr: { "aria-label": `More for step ${n.text}`, "aria-haspopup": "menu", "data-fk": `tp-stepmore-${key}` } });
      setIcon(more, "more-horizontal");
      more.addEventListener("click", () => this.stepMenu(more, path, n));
      if (this.addingUnder === key) this.renderAddInside(li, path, n);
      if (n.children.length > 0) this.renderSteps(li, path, n.children, n.text);
    }
  }

  private renderAddStep(body: HTMLElement, task: Task): void {
    const key = `tp-addstep-${task.id}`;
    const form = body.createEl("form", { cls: "th-tp-form th-tp-addstep" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-sr-only", text: `New step for ${task.title}` });
    const input = this.draftInput(label, key, "Add a step…");
    const ok = form.createEl("button", { type: "submit", cls: "th-btn", attr: { "aria-label": `Add the step to ${task.title}` } });
    setIcon(ok.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    ok.createSpan({ text: "Add step" });
    ok.disabled = this.busy.has(key);
    if (task.kind === "note") form.createEl("p", { cls: "th-tp-hint", text: "Goes under Plan → Steps in the task note." });
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the step first.");
      void this.run(key, async () => {
        if (!(await this.host.plugin.writer.addSubtask(task, text))) throw new Error("The note changed before the step could be added. Try again.");
        this.host.focusAfterRender(key);
      });
    });
  }

  private renderAddInside(li: HTMLElement, path: string, n: Subtask): void {
    const key = `tp-inside-${stepKey(path, n.line)}`;
    const form = li.createEl("form", { cls: "th-tp-form th-tp-addstep th-tp-inside" });
    const label = form.createEl("label", { cls: "th-tp-form-field" });
    label.createSpan({ cls: "th-sr-only", text: `New step inside ${n.text}` });
    const input = this.draftInput(label, key, `Step inside “${n.text}”…`);
    const ok = form.createEl("button", { type: "submit", cls: "th-btn", text: "Add" });
    ok.disabled = this.busy.has(key);
    const cancel = form.createEl("button", { type: "button", cls: "th-btn", text: "Cancel" });
    const close = (): void => {
      this.addingUnder = null;
      this.drafts.delete(key);
      this.errors.delete(key);
      this.host.focusAfterRender(`tp-stepmore-${stepKey(path, n.line)}`);
      this.host.rerender();
    };
    cancel.addEventListener("click", close);
    input.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    });
    const err = this.errorLine(form, key);
    if (err) input.setAttr("aria-describedby", err);
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const text = input.value.trim();
      if (!text) return this.fail(key, "Write the step first.");
      void this.run(key, async () => {
        if (!(await this.host.plugin.writer.addChild(path, n.line, n.raw, text))) throw new Error("The note changed before the step could be added. Try again.");
        this.addingUnder = null;
      });
    });
  }

  // ---------- menus ----------

  private statusItems(menu: Menu, current: StatusKey, set: (s: StatusKey) => void): void {
    for (const s of STATUS_ORDER) {
      menu.addItem((i) => i.setTitle(STATUSES[s].label).setChecked(s === current).onClick(() => {
        if (s !== current) set(s);
      }));
    }
  }

  private taskMenu(button: HTMLElement, task: Task): void {
    const menu = new Menu();
    this.statusItems(menu, task.status, (s) => void this.host.changeStatus(task, s));
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Priority: " + PRIORITIES[task.priority].label).setIcon("flag").setDisabled(true));
    for (const p of PRIORITY_CYCLE) {
      if (p === task.priority) continue;
      menu.addItem((i) => i.setTitle(p === "none" ? "Clear priority" : `Make it ${PRIORITIES[p].label.toLowerCase()}`).onClick(() => void this.host.plugin.writer.setPriority(task, p)));
    }
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Add a step").setIcon("list-plus").onClick(() => {
      this.expanded.add(task.id);
      this.host.focusAfterRender(`tp-addstep-${task.id}`);
      this.host.rerender();
    }));
    menu.addItem((i) => i.setTitle(task.kind === "note" ? "Open task note" : `Open in ${task.sourceName}`).setIcon("file-text").onClick(() => void this.host.openAt(task.path, task.kind === "inline" ? task.line : -1, false)));
    if (task.kind === "inline") {
      menu.addItem((i) => i.setTitle("Delete task").setIcon("trash-2").onClick(() => this.confirmRemove(task.title, task.path, task.line, task.raw, countSubtasks(task.subtasks).total, task.sourceName)));
    }
    this.showMenu(menu, button);
  }

  private stepMenu(button: HTMLElement, path: string, n: Subtask): void {
    const menu = new Menu();
    this.statusItems(menu, n.status, (s) => void this.host.plugin.writer.setSubtaskStatus(path, n.line, n.raw, s));
    menu.addSeparator();
    menu.addItem((i) => i.setTitle("Add a step inside").setIcon("list-plus").onClick(() => {
      this.addingUnder = stepKey(path, n.line);
      this.host.focusAfterRender(`tp-inside-${stepKey(path, n.line)}`);
      this.host.rerender();
    }));
    menu.addItem((i) => i.setTitle("Open in note").setIcon("file-text").onClick(() => void this.host.openAt(path, n.line, false)));
    const name = path.slice(path.lastIndexOf("/") + 1).replace(/\.md$/, "");
    menu.addItem((i) => i.setTitle("Delete step").setIcon("trash-2").onClick(() => this.confirmRemove(n.text, path, n.line, n.raw, countSubtasks(n.children).total, name)));
    this.showMenu(menu, button);
  }

  private showMenu(menu: Menu, button: HTMLElement): void {
    const r = button.getBoundingClientRect();
    menu.showAtPosition({ x: r.left, y: r.bottom });
  }

  private confirmRemove(title: string, path: string, line: number, raw: string, nested: number, source: string): void {
    const extra = nested > 0 ? ` and the ${nested} step${nested === 1 ? "" : "s"} under it` : "";
    new ConfirmModal(this.host.plugin.app, "Delete from the note?", `“${title}”${extra} will be removed from ${source}. Undo with Ctrl+Z in that note.`, "Delete", () => {
      void this.host.plugin.writer.removeLine(path, line, raw).then((ok) => {
        if (ok) new Notice(`Deleted “${title}”`);
      });
    }).open();
  }

  // ---------- form plumbing ----------

  private draftInput(parent: HTMLElement, key: string, placeholder: string): HTMLInputElement {
    const input = parent.createEl("input", { type: "text", attr: { name: key, placeholder, autocomplete: "off", enterkeyhint: "done", "data-fk": key } });
    input.value = this.drafts.get(key) ?? "";
    if (this.errors.has(key)) input.setAttr("aria-invalid", "true");
    input.addEventListener("input", () => {
      this.drafts.set(key, input.value);
      if (this.errors.delete(key)) {
        input.removeAttribute("aria-invalid");
        parent.closest("form")?.querySelector(".th-tp-err")?.empty();
      }
    });
    return input;
  }

  /** The error line under a form; returns its id when there is an error to point at. */
  private errorLine(form: HTMLElement, key: string): string | null {
    const id = `th-tp-err-${this.uid++}`;
    const msg = this.errors.get(key) ?? "";
    form.createEl("p", { cls: "th-tp-err", text: msg, attr: { id, role: "alert" } });
    return msg ? id : null;
  }

  private fail(key: string, message: string): void {
    this.errors.set(key, message);
    this.host.focusAfterRender(key);
    this.host.rerender();
  }

  private async run(key: string, work: () => Promise<void>): Promise<void> {
    this.busy.add(key);
    this.errors.delete(key);
    this.host.rerender();
    try {
      await work();
      this.drafts.delete(key);
    } catch (e: unknown) {
      this.errors.set(key, e instanceof Error ? e.message : String(e));
      this.host.focusAfterRender(key);
    } finally {
      this.busy.delete(key);
      this.host.rerender();
    }
  }
}
