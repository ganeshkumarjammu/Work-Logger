import { ItemView, Keymap, Notice, Platform, debounce, moment, setIcon, type PaneType, type WorkspaceLeaf } from "obsidian";
import type TaskHubPlugin from "./main";
import {
  BOARD_COLUMNS, PRIORITIES, PRIORITY_CYCLE, STATUSES, STATUS_ICON, assertNever, countSubtasks,
  activeStep, currentTasks, type BoardColumn, type Priority, type Project, type StatusKey, type Task, type Undo,
} from "./model";
import { formatEst, formatTaskTime } from "./parse";
import { FOCUS_ICON, elapsedMs, formatClock, type FocusRun, runLabel } from "./focus";
import { openStepMenu } from "./focus-modals";
import { byPriorityThenDue, deadlineLoad, isStale, pace, reviewQueue } from "./insight";
import { openMoveMenu, taskEntries } from "./move-menu";
import { CalendarPane } from "./calendar-pane";
import { PlanPane } from "./plan";
import { ReviewPane } from "./review";
import { YearPane } from "./year";
import { TodayPane, moreAction } from "./today";
import { dateButton } from "./date-pick";
import { fact, button, formatDate, kindMark, priorityButton, renderAddBox, renderRow, stepList, setStatus, todayIso, type Mode, type PaneHost } from "./ui";

export const VIEW_TYPE = "task-hub-board";

const ALL = "__all";
const NO_PROJECT = "__none";
const PAGE = 40;

/** Changes only when the screens need drawing again, so the 1-second tick doesn't. */
const runKey = (r: FocusRun | null): string | null => (r ? `${r.startedAt}:${runLabel(r)}:${r.pausedAt ?? ""}` : null);

interface Filters {
  query: string;
  project: string;
  priority: Priority | typeof ALL;
}

const EMPTY_HINT: Record<BoardColumn, string> = {
  open: "Nothing open. Write - [ ] in any note and it shows up here.",
  now: "Nothing to do now. Drag up to a few tasks here, or set their status to Do now.",
  doing: "Nothing in progress.",
  done: "Nothing finished in this period yet.",
};

/** The tabs. "plan" and "year" belong to Today and "project" to Projects. */
const TABS = [
  { mode: "today", label: "Today", icon: "sun", also: ["plan", "year"] },
  { mode: "calendar", label: "Calendar", icon: "calendar", also: [] },
  { mode: "board", label: "Board", icon: "kanban", also: [] },
  { mode: "projects", label: "Projects", icon: "folder-kanban", also: ["project"] },
  { mode: "review", label: "Review", icon: "archive", also: [] },
] as const satisfies readonly { mode: Mode; label: string; icon: string; also: readonly Mode[] }[];

const SCREEN_TITLE: Record<Mode, string> = {
  today: "Today", calendar: "Calendar", plan: "Plan tomorrow", year: "Routines this year", review: "Review old tasks", board: "Task board", projects: "Projects", project: "Project",
};

export class TaskHubView extends ItemView implements PaneHost {
  private mode: Mode = "today";
  private readonly todayPane = new TodayPane(this);
  private readonly calendarPane = new CalendarPane(this);
  private readonly reviewPane = new ReviewPane(this);
  private readonly planPane = new PlanPane(this);
  private readonly yearPane = new YearPane(this);
  private undo: { label: string; run: Undo; celebrate: boolean } | null = null;
  private showParked = false;
  private openProject: string | null = null;
  /** Which focus run the screen was last drawn for, so the 1-second tick doesn't redraw everything. */
  private renderedRun: string | null = null;
  private mobileCol: BoardColumn = "now";
  private filters: Filters = { query: "", project: ALL, priority: ALL };
  private readonly expanded = new Set<string>();
  private readonly limits = new Map<BoardColumn, number>();
  private unsubscribe: (() => void) | null = null;
  private readonly renderSoon = debounce(() => this.render(), 150, true);

  constructor(leaf: WorkspaceLeaf, readonly plugin: TaskHubPlugin) {
    super(leaf);
  }

  override getViewType(): string {
    return VIEW_TYPE;
  }
  override getDisplayText(): string {
    return "Task Hub";
  }
  override getIcon(): string {
    return "kanban";
  }

  override async onOpen(): Promise<void> {
    const offIndex = this.plugin.index.onChange(() => this.render());
    const offFocus = this.plugin.focus.onChange(() => this.updateClock());
    this.unsubscribe = () => {
      offIndex();
      offFocus();
    };
    this.registerDomEvent(this.contentEl, "keydown", (e: KeyboardEvent) => {
      if (this.mode !== "review" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof HTMLElement && e.target.matches("input, select, textarea")) return;
      if (this.reviewPane.onKey(e.key)) e.preventDefault();
    });
    // "Done by about 15:30" moves on by itself, without touching anything you may be typing.
    this.registerInterval(window.setInterval(() => this.todayPane.tick(), 30_000));
    this.contentEl.tabIndex = -1;
    this.render();
  }

  // ---------- what screens can ask for ----------

  refresh(): void {
    this.render();
  }

  go(mode: Mode): void {
    if (mode !== this.mode) this.undo = null;
    this.mode = mode;
    this.contentEl.scrollTop = 0;
    this.render();
    if (mode === "review") this.contentEl.focus({ preventScroll: true });
  }

  async act(label: string, run: () => Promise<Undo | null>, celebrate = false): Promise<boolean> {
    try {
      const undo = await run();
      if (!undo) {
        this.render();
        return false;
      }
      this.undo = { label, run: undo, celebrate };
      this.render();
      return true;
    } catch (err) {
      new Notice(`Task Hub: ${err instanceof Error ? err.message : String(err)}`);
      this.render();
      return false;
    }
  }

  private setStatus(task: Task, status: StatusKey): void {
    setStatus(this, task, status, STATUSES[status].label);
  }

  /** Always in the page, so screen readers hear each change. */
  private renderUndo(root: HTMLElement): void {
    const bar = root.createDiv({ cls: "th-undo", attr: { role: "status" } });
    const u = this.undo;
    if (!u) return;
    bar.toggleClass("is-done", u.celebrate);
    if (u.celebrate) setIcon(bar.createSpan({ cls: "th-icon th-cheer", attr: { "aria-hidden": "true" } }), "check-circle");
    bar.createSpan({ cls: "th-undo-text", text: u.label });
    button(bar, "undo", { label: "Undo", icon: "undo-2", onClick: () => {
      this.undo = null;
      void u.run().catch((err: unknown) => new Notice(`Could not undo: ${err instanceof Error ? err.message : String(err)}`)).finally(() => this.render());
    } });
  }

  override async onClose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Show the board filtered to one project (used by the command palette and project cards). */
  showProject(name: string): void {
    this.filters = { ...this.filters, project: name };
    this.mode = "board";
    this.render();
  }

  /** Open one project's page. */
  showProjectPage(name: string): void {
    this.openProject = name;
    this.mode = "project";
    this.contentEl.scrollTop = 0;
    this.render();
  }

  /** The project new tasks should default to, given what's on screen. */
  private contextProject(): string | null {
    if (this.mode === "project") return this.openProject;
    const p = this.filters.project;
    return this.mode === "board" && p !== ALL && p !== NO_PROJECT ? p : null;
  }

  // ---------- render root ----------

  private render(): void {
    const root = this.contentEl;
    const active = document.activeElement;
    const keepFocus = active instanceof HTMLElement && root.contains(active) ? active.dataset["fk"] : undefined;
    const caret = active instanceof HTMLInputElement ? active.selectionStart : null;
    const scroll = root.scrollTop;

    this.renderedRun = runKey(this.plugin.focus.run);
    root.empty();
    root.addClass("th-root");
    const state = this.plugin.index.state;
    switch (state.status) {
      case "loading":
        this.renderSkeleton(root);
        break;
      case "error": {
        const box = root.createDiv({ cls: "th-message", attr: { role: "alert" } });
        box.createEl("p", { text: `Task Hub couldn't read your vault: ${state.message}` });
        const retry = box.createEl("button", { text: "Try again", cls: "th-btn mod-cta" });
        retry.addEventListener("click", () => void this.plugin.index.rebuild());
        break;
      }
      case "ready":
        this.renderReady(root);
        break;
      default:
        assertNever(state);
    }

    this.plugin.banner.render();
    root.scrollTop = scroll;
    if (keepFocus) {
      const el = root.querySelector<HTMLElement>(`[data-fk="${CSS.escape(keepFocus)}"]`);
      el?.focus();
      if (el instanceof HTMLInputElement && caret !== null) el.setSelectionRange(caret, caret);
    }
  }

  private renderSkeleton(root: HTMLElement): void {
    root.createEl("p", { cls: "th-sr-only", text: "Loading tasks…", attr: { role: "status" } });
    const board = root.createDiv({ cls: "th-board", attr: { "aria-hidden": "true" } });
    for (let c = 0; c < BOARD_COLUMNS.length; c++) {
      const col = board.createDiv({ cls: "th-col" });
      col.createDiv({ cls: "th-skel th-skel-head" });
      for (let i = 0; i < 3; i++) col.createDiv({ cls: "th-skel th-skel-card" });
    }
  }

  private renderReady(root: HTMLElement): void {
    const tasks = this.plugin.index.tasks();
    const projects = this.plugin.index.projects();
    this.renderToolbar(root, projects);

    if (tasks.length === 0 && projects.length === 0) {
      const box = root.createDiv({ cls: "th-message" });
      box.createEl("h3", { text: "No tasks found" });
      box.createEl("p", { text: "Write - [ ] something in any note, or check which folders Task Hub is allowed to read." });
      const btn = box.createEl("button", { text: "Open Task Hub settings", cls: "th-btn mod-cta" });
      btn.addEventListener("click", () => this.plugin.openSettings());
      return;
    }

    this.renderUndo(root);
    switch (this.mode) {
      case "today":
        this.renderNow(root, tasks);
        this.updateClock();
        this.todayPane.render(root, tasks);
        break;
      case "calendar":
        this.calendarPane.render(root, tasks, projects);
        break;
      case "plan":
        this.planPane.render(root, tasks);
        break;
      case "year":
        this.yearPane.render(root);
        break;
      case "review":
        this.reviewPane.render(root, tasks);
        break;
      case "board":
        this.renderBoard(root, tasks);
        break;
      case "projects":
        this.renderProjects(root, projects, tasks);
        break;
      case "project":
        this.renderProjectPage(root, projects.find((p) => p.name === this.openProject));
        break;
      default:
        assertNever(this.mode);
    }
  }

  // ---------- toolbar ----------

  private renderToolbar(root: HTMLElement, projects: readonly Project[]): void {
    root.createEl("h2", { cls: "th-sr-only", text: this.mode === "project" ? `Project: ${this.openProject ?? ""}` : SCREEN_TITLE[this.mode] });
    const bar = root.createDiv({ cls: "th-toolbar" });
    const tabs = bar.createDiv({ cls: "th-tabs", attr: { role: "group", "aria-label": "View" } });
    const old = reviewQueue(this.plugin.index.tasks(), todayIso(), this.plugin.settings.staleDays).length;
    for (const { mode, label, icon, also } of TABS) {
      const pressed = this.mode === mode || also.some((m) => m === this.mode);
      const b = tabs.createEl("button", { cls: "th-tab", attr: { "aria-pressed": String(pressed), "data-fk": `tab-${mode}`, title: label } });
      setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ text: label });
      if (mode === "review" && old > 0) b.createSpan({ cls: "th-count", text: String(old), attr: { "aria-label": `${old} waiting` } });
      b.addEventListener("click", () => this.go(mode));
    }

    if (this.mode === "board") {
      const search = bar.createEl("label", { cls: "th-field th-search" });
      search.createSpan({ text: "Search tasks", cls: "th-sr-only" });
      const input = search.createEl("input", { type: "search", attr: { placeholder: "Search…", autocomplete: "off", "data-fk": "search" } });
      input.value = this.filters.query;
      input.addEventListener("input", () => {
        this.filters = { ...this.filters, query: input.value };
        this.renderSoon();
      });

      const proj = bar.createEl("label", { cls: "th-field th-filter th-filter-project" });
      proj.createSpan({ cls: "th-sr-only", text: "Project" });
      const ps = proj.createEl("select", { cls: "dropdown", attr: { "data-fk": "filter-project" } });
      ps.createEl("option", { value: ALL, text: "All projects" });
      ps.createEl("option", { value: NO_PROJECT, text: "No project" });
      for (const p of [...projects].sort((a, b) => a.name.localeCompare(b.name))) ps.createEl("option", { value: p.name, text: p.name });
      ps.value = this.filters.project;
      ps.addEventListener("change", () => {
        this.filters = { ...this.filters, project: ps.value };
        this.render();
      });

      const pri = bar.createEl("label", { cls: "th-field th-filter" });
      pri.createSpan({ cls: "th-sr-only", text: "Priority" });
      const prs = pri.createEl("select", { cls: "dropdown", attr: { "data-fk": "filter-priority" } });
      prs.createEl("option", { value: ALL, text: "Any priority" });
      for (const p of PRIORITY_CYCLE) prs.createEl("option", { value: p, text: PRIORITIES[p].label });
      prs.value = this.filters.priority;
      prs.addEventListener("change", () => {
        const v = PRIORITY_CYCLE.find((p) => p === prs.value) ?? ALL;
        this.filters = { ...this.filters, priority: v };
        this.render();
      });
    }

    const actions = bar.createDiv({ cls: "th-actions" });
    if (this.mode === "projects" || this.mode === "project") {
      const np = actions.createEl("button", { cls: "th-btn", attr: { "data-fk": "new-project" } });
      setIcon(np.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "folder-plus");
      np.createSpan({ text: "New project" });
      np.addEventListener("click", () => this.plugin.openNewProject((name) => this.showProjectPage(name)));
    }
    const add = actions.createEl("button", { cls: "th-btn is-soft th-add", attr: { "data-fk": "add", "aria-label": "Add task" } });
    setIcon(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    add.createSpan({ text: "Add task" });
    add.addEventListener("click", () => this.plugin.openQuickAdd(this.contextProject()));

    const rescan = actions.createEl("button", { cls: "th-btn th-icon-btn th-rescan", attr: { "aria-label": "Rescan vault", "data-fk": "rescan" } });
    setIcon(rescan, "refresh-cw");
    rescan.addEventListener("click", () => void this.plugin.index.rebuild());
  }

  // ---------- board ----------

  private matches(t: Task): boolean {
    const f = this.filters;
    if (f.project === NO_PROJECT ? t.project !== null : f.project !== ALL && t.project !== f.project) return false;
    if (f.priority !== ALL && t.priority !== f.priority) return false;
    const q = f.query.trim().toLowerCase();
    if (q && !`${t.title} ${t.sourceName} ${t.project ?? ""}`.toLowerCase().includes(q)) return false;
    return true;
  }

  /** Ticks the banner clock without re-rendering the board (keeps focus and scroll). */
  private updateClock(): void {
    const run = this.plugin.focus.run;
    const clock = this.contentEl.querySelector<HTMLElement>(".th-now-clock");
    // Re-render only when a run starts, stops or switches task; every other tick just updates the clock text.
    // (Before, any page without the banner re-rendered every second, wiping half-typed input.)
    const key = runKey(run);
    if (key !== this.renderedRun) {
      this.renderedRun = key;
      this.render();
      return;
    }
    if (run && clock) clock.setText(`${formatClock(elapsedMs(run))}${run.pausedAt !== null ? "" : run.streak > 0 ? ` 🔥${run.streak}` : ""}`);
    if (run) this.contentEl.querySelector(".th-now-next")?.setText(run.pausedAt !== null ? "paused" : run.nextCheckAt === null ? "" : `check-in ${formatClock(run.nextCheckAt - Date.now())}`);
  }

  /** What you're on, at the top: the running focus, or else the task in progress. Project › task, the step, and why. */
  private renderNow(root: HTMLElement, all: readonly Task[]): void {
    const { focus } = this.plugin;
    const run = focus.run;
    const doing = currentTasks(all);
    const task = run ? this.plugin.focusedTask() : (doing[0] ?? null);
    if (!run && !task) {
      const idle = root.createEl("section", { cls: "th-now", attr: { "aria-label": "Current task" } });
      idle.createDiv({ cls: "th-now-text" }).createEl("p", { cls: "th-now-line", text: "Nothing in progress." });
      button(idle.createDiv({ cls: "th-now-actions" }), "now-choose", { label: "Choose a task", icon: FOCUS_ICON, soft: true, onClick: () => this.plugin.openFocusPicker() });
      return;
    }
    const name = run?.title ?? task?.title ?? "";
    const step = run ? run.what : task ? (activeStep(task.subtasks)?.name ?? "") : "";
    const project = run?.practice != null ? "Routine" : ((run ? run.project : task?.project) ?? "");
    const why = (run ? run.why : task?.why) ?? "";
    const running = run !== null && run.pausedAt === null;

    const box = root.createEl("section", { cls: `th-now${running ? " is-focusing" : run ? " is-paused" : ""}`, attr: { "aria-label": "Current task" } });
    setIcon(box.createSpan({ cls: "th-icon th-now-icon", attr: { "aria-hidden": "true" } }), run && !running ? "pause" : FOCUS_ICON);
    const text = box.createDiv({ cls: "th-now-text" });
    const above = [project === name ? "" : project, step ? name : ""].filter((x) => x !== "").join(" › ");
    text.createEl("p", { cls: "th-now-kicker", text: [running ? "" : run ? "Paused" : "In progress", above].filter((x) => x !== "").join(" · "), attr: { title: above } });
    const main = step || name;
    if (task) {
      const title = text.createEl("button", { cls: "th-link th-now-title", text: main, attr: { type: "button", "data-fk": "now-open", title: `${main}\nOpen ${task.sourceName}` } });
      title.addEventListener("click", (e: MouseEvent) => void this.plugin.openTask(task, Keymap.isModEvent(e)));
    } else text.createEl("p", { cls: "th-now-title", text: main });
    // One line; the rest shows when you hover.
    const notes = [why ? `Why: ${why}` : "", run?.intention ? `Done when: ${run.intention}` : "", run?.threat ? `Guard against: ${run.threat}` : "", doing.length > 1 ? `${doing.length} tasks are in progress` : ""].filter((x) => x !== "");
    if (notes.length > 0) text.createEl("p", { cls: "th-now-line", text: notes.join(" · "), attr: { title: notes.join("\n") } });
    if (run) {
      const time = box.createDiv({ cls: "th-now-time", attr: { role: "timer", "aria-live": "off" } });
      time.createSpan({ cls: "th-now-clock" });
      time.createSpan({ cls: "th-now-next" });
    }

    const actions = box.createDiv({ cls: "th-now-actions" });
    if (run) {
      button(actions, "now-pause", { label: running ? "Pause" : "Resume", icon: running ? "pause" : "play", soft: true, onClick: () => this.plugin.togglePause() });
      if (run.practice === null) button(actions, "now-step", { label: "Step", icon: "list-tree", soft: true, onClick: (at) => openStepMenu(this.plugin, at) });
      button(actions, "now-stop", { label: "Stop", icon: "square", soft: true, onClick: () => this.plugin.openStop() });
    } else if (task) button(actions, "now-start", { label: "Start focus", icon: FOCUS_ICON, primary: true, onClick: () => this.plugin.focusOn(task) });
    if (task) button(actions, "now-done", { label: "Mark done", icon: "check", soft: true, onClick: () => this.setStatus(task, "done") });
    // Narrow screens show only the icons, so the names stay for hovering and for screen readers.
    for (const b of actions.findAll("button")) {
      b.title = b.textContent ?? "";
      b.setAttr("aria-label", b.title);
    }
  }

  /** Is the current-task card on screen? Then the floating bar would say it twice. */
  showsNow(): boolean {
    return this.contentEl.isShown() && this.contentEl.querySelector(".th-now") !== null;
  }

  private renderBoard(root: HTMLElement, all: readonly Task[]): void {
    this.renderNow(root, all);
    this.updateClock();
    const s = this.plugin.settings;
    const cutoff = moment().subtract(s.doneDays, "days");
    const cutoffIso = cutoff.format("YYYY-MM-DD");
    const today = todayIso();
    const byId = new Map(all.map((t) => [t.id, t]));
    // Old tasks wait in Review. A search still finds them.
    const searching = this.filters.query.trim() !== "";
    const matching = all.filter((t) => this.matches(t));
    const visible = searching ? matching : matching.filter((t) => !isStale(t, today, s.staleDays));
    const hidden = matching.length - visible.length;
    if (hidden > 0) {
      const note = root.createDiv({ cls: "th-resting" });
      note.createSpan({ text: `${hidden} open ${hidden === 1 ? "task" : "tasks"} older than ${s.staleDays} days ${hidden === 1 ? "is" : "are"} in Review.` });
      button(note, "resting-review", { label: "Review them", onClick: () => this.go("review") });
    }

    const columnItems = (col: BoardColumn): Task[] => {
      const items = visible.filter((t) => t.status === col);
      if (col !== "done") return items.sort(byPriorityThenDue);
      return items
        .filter((t) => (t.completedOn ? t.completedOn >= cutoffIso : t.mtime >= cutoff.valueOf()))
        .sort((a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || b.mtime - a.mtime);
    };
    const byCol = new Map(BOARD_COLUMNS.map((c) => [c, columnItems(c)] as const));

    // Narrow screens (phones, side panes): one column at a time, picked here. Hidden by CSS on wide screens.
    const nav = root.createDiv({ cls: "th-colnav", attr: { role: "group", "aria-label": "Column" } });
    for (const col of BOARD_COLUMNS) {
      const b = nav.createEl("button", { cls: `th-colnav-btn th-colnav-${col}`, attr: { "aria-pressed": String(this.mobileCol === col), "data-fk": `colnav-${col}` } });
      setIcon(b.createSpan({ cls: `th-icon th-tone-${col}`, attr: { "aria-hidden": "true" } }), STATUS_ICON[col]);
      b.createSpan({ text: STATUSES[col].label });
      b.createSpan({ cls: "th-count", text: String(byCol.get(col)?.length ?? 0) });
      b.addEventListener("click", () => {
        this.mobileCol = col;
        this.render();
      });
    }

    const board = root.createDiv({ cls: "th-board" });
    for (const col of BOARD_COLUMNS) {
      const items = byCol.get(col) ?? [];
      const section = board.createEl("section", {
        cls: `th-col th-col-${col}${this.mobileCol === col ? " is-current" : ""}`,
        attr: { "aria-labelledby": `th-h-${col}` },
      });
      const head = section.createDiv({ cls: "th-col-head" });
      const h = head.createEl("h3", { attr: { id: `th-h-${col}` } });
      setIcon(h.createSpan({ cls: `th-icon th-tone-${col}`, attr: { "aria-hidden": "true" } }), STATUS_ICON[col]);
      h.createSpan({ text: col === "done" ? `Done · last ${s.doneDays} days` : STATUSES[col].label });
      h.createSpan({ cls: "th-count", text: String(items.length) });

      const est = items.reduce((sum, t) => sum + (t.estMinutes ?? 0), 0);
      if (est > 0 && col !== "done") head.createSpan({ cls: "th-col-est", text: `≈ ${formatEst(est)}` });
      if (col === "now" && items.length > s.wipLimit) {
        head.createEl("p", { cls: "th-warn", text: `Over your limit: ${items.length} of ${s.wipLimit}. Move some back to Open.`, attr: { role: "status" } });
      }
      if (col === "doing" && items.length > 1) head.createEl("p", { cls: "th-hint", text: "Keep one here. Move the rest back." });

      section.addEventListener("dragover", (e: DragEvent) => {
        e.preventDefault();
        section.addClass("is-drop");
      });
      section.addEventListener("dragleave", (e: DragEvent) => {
        if (!(e.relatedTarget instanceof Node) || !section.contains(e.relatedTarget)) section.removeClass("is-drop");
      });
      section.addEventListener("drop", (e: DragEvent) => {
        e.preventDefault();
        section.removeClass("is-drop");
        const task = byId.get(e.dataTransfer?.getData("text/plain") ?? "");
        if (task && task.status !== col) this.setStatus(task, col);
      });

      const list = section.createDiv({ cls: "th-cards" });
      if (items.length === 0) {
        list.createEl("p", { cls: "th-empty", text: EMPTY_HINT[col] });
        continue;
      }
      const limit = this.limits.get(col) ?? PAGE;
      for (const t of items.slice(0, limit)) this.renderCard(list, t, today);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-btn th-more", text: `Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `more-${col}` } });
        more.addEventListener("click", () => {
          this.limits.set(col, limit + PAGE);
          this.render();
        });
      }
    }
  }

  private renderCard(parent: HTMLElement, task: Task, today: string): void {
    // Drag is a desktop shortcut only; on touch it fights scrolling. The status menu works everywhere.
    const card = parent.createEl("article", { cls: `th-card th-pri-${task.priority} is-${task.status}`, attr: { draggable: String(!Platform.isMobile) } });
    card.addEventListener("dragstart", (e: DragEvent) => {
      e.dataTransfer?.setData("text/plain", task.id);
      card.addClass("is-dragging");
    });
    card.addEventListener("dragend", () => card.removeClass("is-dragging"));

    const head = card.createDiv({ cls: "th-card-head" });
    const check = head.createEl("input", {
      type: "checkbox",
      cls: "th-check",
      attr: { "aria-label": `Mark “${task.title}” ${task.status === "done" ? "not done" : "done"}`, "data-fk": `check-${task.id}` },
    });
    check.checked = task.status === "done";
    check.addEventListener("change", () => this.setStatus(task, check.checked ? "done" : "open"));

    // Click the title to list its subtasks (and add more). The separate button opens the note.
    const isOpen = this.expanded.has(task.id);
    const panelId = `th-panel-${task.id.replace(/[^\w-]/g, "_")}`;
    const title = head.createEl("button", {
      cls: "th-title",
      attr: { "data-fk": `title-${task.id}`, "aria-expanded": String(isOpen), "aria-controls": panelId, title: isOpen ? "Hide subtasks" : "Show subtasks" },
    });
    title.createSpan({ text: task.title });
    title.addEventListener("click", () => this.toggleExpanded(task.id));

    const run = this.plugin.focus.run;
    const focusingThis = run !== null && this.plugin.focusedTask()?.id === task.id;
    const live = task.status !== "done" && task.status !== "cancelled";
    // Always the same order: name, then what's known about it, then where it lives and what you can do.
    const meta = card.createDiv({ cls: "th-meta" });
    const foot = card.createDiv({ cls: "th-card-foot" });
    const where = foot.createDiv({ cls: "th-where" });
    if (focusingThis) fact(meta, run?.pausedAt === null ? FOCUS_ICON : "pause", "", run?.pausedAt === null ? "Focusing now" : "Focus paused", "th-focusing");
    if (task.due) {
      const overdue = task.due < today && live;
      const day = task.due === today ? "today" : formatDate(task.due);
      const whole = overdue ? `Overdue since ${day}` : `Due ${day}`;
      if (live) dateButton(meta, this, task, { fk: "date", short: day, whole, cls: overdue ? "th-late" : "" });
      else fact(meta, "calendar", day, whole);
    } else if (live) dateButton(meta, this, task, { fk: "date", short: task.scheduled ? formatDate(task.scheduled) : "", whole: task.scheduled ? `Planned ${formatDate(task.scheduled)}` : "Set a date", cls: task.scheduled ? "" : "is-unset" });
    const time = formatTaskTime(task);
    if (time) fact(meta, "clock", time, `Time: ${time}`);
    const prog = countSubtasks(task.subtasks);
    if (prog.total > 0) {
      const toggle = meta.createEl("button", { cls: "th-link th-fact", attr: { type: "button", title: "Show the steps", "aria-label": `${prog.done} of ${prog.total} steps done`, "aria-expanded": String(isOpen), "aria-controls": panelId, "data-fk": `subs-${task.id}` } });
      setIcon(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "list-tree");
      toggle.createSpan({ text: `${prog.done}/${prog.total}` });
      toggle.addEventListener("click", () => this.toggleExpanded(task.id));
    }
    if (task.project && this.contextProject() !== task.project) {
      const p = where.createEl("button", { cls: "th-link th-project-name", attr: { type: "button", "aria-label": `Show only project ${task.project}`, title: `Show only ${task.project}`, "data-fk": `only-${task.id}` } });
      setIcon(p.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "folder");
      p.createSpan({ text: task.project });
      p.addEventListener("click", () => this.showProject(task.project ?? ALL));
    } else if (task.sourceName !== task.project && task.sourceName !== task.title) where.createSpan({ text: task.sourceName, attr: { title: task.sourceName } });

    const tools = foot.createDiv({ cls: "th-card-tools" });
    kindMark(tools, this, task);
    if (live) priorityButton(tools, this, task);
    if (live && !focusingThis) button(tools, `focus-${task.id}`, { label: "Focus", icon: FOCUS_ICON, iconOnly: true, onClick: () => void this.plugin.focusOn(task) }, `Focus on “${task.title}”`);
    button(tools, `more-${task.id}`, { label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openMoveMenu(this, task, at, taskEntries(this, task)) }, `More for “${task.title}”: open, status, priority, lists`);

    if (isOpen) {
      const panel = card.createDiv({ cls: "th-panel", attr: { id: panelId } });
      stepList(panel, this, task);
    }
  }

  private toggleExpanded(id: string): void {
    if (this.expanded.has(id)) this.expanded.delete(id);
    else this.expanded.add(id);
    this.render();
  }

  // ---------- projects ----------

  private renderProjects(root: HTMLElement, projects: readonly Project[], tasks: readonly Task[]): void {
    const live = (p: Project): Task[] => p.tasks.filter((t) => t.status !== "cancelled");
    const activeCount = (p: Project): number => p.tasks.filter((t) => t.status === "now" || t.status === "doing").length;
    const openCount = (p: Project): number => p.tasks.filter((t) => t.status === "open").length;
    const sorted = [...projects].sort((a, b) => activeCount(b) - activeCount(a) || openCount(b) - openCount(a) || a.name.localeCompare(b.name));

    const today = todayIso();
    const yourPace = pace(tasks);
    const grid = root.createDiv({ cls: "th-projects th-box is-open" });
    const parked = sorted.filter((p) => p.parked);
    const list = sorted.filter((p) => !p.parked || this.showParked);
    for (const p of list) {
      const all = live(p);
      const done = all.filter((t) => t.status === "done").length;
      const headingId = `th-p-${p.name.replace(/[^\w-]/g, "_")}`;
      const row = grid.createEl("article", { cls: "th-project", attr: { "aria-labelledby": headingId } });
      const body = row.createDiv({ cls: "th-project-body" });
      const h = body.createEl("h3", { attr: { id: headingId } });
      const link = h.createEl("button", { cls: "th-link", text: p.name, attr: { type: "button", "data-fk": `proj-page-${p.name}`, title: "Open project page" } });
      link.addEventListener("click", () => this.showProjectPage(p.name));

      const next = p.tasks.filter((t) => t.status === "now" || t.status === "doing" || t.status === "open").sort(byPriorityThenDue)[0];
      body.createEl("p", { cls: next ? "th-project-next" : "th-hint", text: next ? next.title : "No next step yet" });
      const d = deadlineLoad(p, today, yourPace);
      if (d) {
        const when = d.daysLeft < 0 ? `Deadline passed ${formatDate(p.deadline ?? today)}` : `${d.daysLeft} ${d.daysLeft === 1 ? "day" : "days"} left`;
        const cost = d.likely > 0 ? `needs about ${formatEst(d.perWeek)} a week` : "set times on its tasks to see the hours it needs";
        body.createEl("p", { cls: `th-hint${d.daysLeft < 0 ? " th-late" : ""}`, text: `${when}, ${cost}` });
      }

      const prog = row.createDiv({ cls: "th-project-prog" });
      if (all.length > 0) {
        prog.createSpan({ text: `${done}/${all.length}`, attr: { title: `${done} of ${all.length} done` } });
        const bar = prog.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${p.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(all.length), "aria-valuenow": String(done) } });
        bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round((done / all.length) * 100)}%`;
      } else prog.createSpan({ text: "No tasks" });

      const tools = row.createDiv({ cls: "th-card-tools" });
      if (next) button(tools, `proj-focus-${p.name}`, { label: "Focus", icon: FOCUS_ICON, iconOnly: true, onClick: () => void this.plugin.focusOn(next) }, `Focus on next: ${next.title}`);
      button(tools, `proj-show-${p.name}`, { label: "Show on board", icon: "kanban", iconOnly: true, onClick: () => this.showProject(p.name) }, `Show ${p.name} on the board`);
      const notePath = p.notePath;
      if (notePath) button(tools, `proj-open-${p.name}`, { label: "Open note", icon: "file-text", iconOnly: true, onClick: () => void this.openPath(notePath, -1, false) }, `Open the note for ${p.name}`);
    }

    if (parked.length > 0) {
      const more = button(root.createDiv({ cls: "th-rest th-parked" }), "parked-toggle", {
        label: this.showParked ? `Hide ${parked.length} parked` : `Show ${parked.length} parked (someday, waiting, done)`,
        onClick: () => {
          this.showParked = !this.showParked;
          this.render();
        },
      });
      more.setAttr("aria-expanded", String(this.showParked));
    }

    const unfiled = tasks.filter((t) => t.project === null && t.status !== "done" && t.status !== "cancelled").length;
    if (unfiled > 0) {
      const row = grid.createEl("article", { cls: "th-project" });
      const body = row.createDiv({ cls: "th-project-body" });
      body.createEl("h3").createEl("button", { cls: "th-link", text: "Not in a project", attr: { type: "button", "data-fk": "proj-none" } }).addEventListener("click", () => this.showProject(NO_PROJECT));
      body.createEl("p", { cls: "th-hint", text: `${unfiled} open tasks from journals and other notes` });
    }
  }

  // ---------- one project's page ----------

  private renderProjectPage(outer: HTMLElement, p: Project | undefined): void {
    const root = outer.createDiv({ cls: "th-project-page" });
    const back = root.createEl("button", { cls: "th-btn th-back", attr: { "data-fk": "proj-back" } });
    setIcon(back.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "arrow-left");
    back.createSpan({ text: "All projects" });
    back.addEventListener("click", () => {
      this.mode = "projects";
      this.openProject = null;
      this.render();
    });

    if (!p) {
      const box = root.createDiv({ cls: "th-message", attr: { role: "alert" } });
      box.createEl("p", { text: `The project “${this.openProject ?? ""}” wasn't found. It may have been renamed, archived or moved.` });
      return;
    }

    const live = p.tasks.filter((t) => t.status !== "cancelled");
    const done = live.filter((t) => t.status === "done").length;
    const head = root.createEl("header", { cls: "th-page-head" });
    head.createEl("h3", { cls: "th-page-title", text: p.name });
    head.createEl("p", { cls: "th-project-counts", text: live.length === 0 ? "No todos yet" : `${live.length - done} to do · ${done} done` });
    if (live.length > 0) {
      const bar = head.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${p.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(live.length), "aria-valuenow": String(done) } });
      bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round((done / live.length) * 100)}%`;
    }
    const notePath = p.notePath;
    if (notePath) {
      const open = head.createEl("button", { cls: "th-btn", attr: { "data-fk": "page-open-note" } });
      setIcon(open.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "external-link");
      open.createSpan({ text: "Open project note" });
      open.addEventListener("click", (e: MouseEvent) => void this.openPath(notePath, -1, Keymap.isModEvent(e)));
    }

    renderAddBox(root, "add-todo", `Add a todo to ${p.name}…`, `Add a todo to ${p.name}`, (text, day) => this.plugin.writer.addTodoToProject(p, this.plugin.onDayText(text, day)), "");

    const today = todayIso();
    const cutoff = moment().subtract(this.plugin.settings.doneDays, "days");
    const cutoffIso = cutoff.format("YYYY-MM-DD");
    const groups: { col: BoardColumn; label: string; items: Task[] }[] = [
      { col: "doing", label: STATUSES.doing.label, items: live.filter((t) => t.status === "doing").sort(byPriorityThenDue) },
      { col: "now", label: STATUSES.now.label, items: live.filter((t) => t.status === "now").sort(byPriorityThenDue) },
      { col: "open", label: STATUSES.open.label, items: live.filter((t) => t.status === "open").sort(byPriorityThenDue) },
      {
        col: "done",
        label: `Done · last ${this.plugin.settings.doneDays} days`,
        items: live
          .filter((t) => t.status === "done" && (t.completedOn ? t.completedOn >= cutoffIso : t.mtime >= cutoff.valueOf()))
          .sort((a, b) => (b.completedOn ?? "").localeCompare(a.completedOn ?? "") || b.mtime - a.mtime),
      },
    ];
    if (live.every((t) => t.status === "done")) {
      root.createEl("p", { cls: "th-warn th-page-warn", text: "No next action. Add one above, or archive this project if it's finished." });
    }
    for (const g of groups) {
      if (g.items.length === 0) continue;
      const section = root.createEl("section", { cls: `th-box is-${g.col}`, attr: { "aria-labelledby": `th-g-${g.col}` } });
      const h = section.createEl("h4", { cls: "th-box-head", attr: { id: `th-g-${g.col}` } });
      setIcon(h.createSpan({ cls: `th-icon th-tone-${g.col}`, attr: { "aria-hidden": "true" } }), STATUS_ICON[g.col]);
      h.createSpan({ text: g.label });
      h.createSpan({ cls: "th-count", text: String(g.items.length) });
      const list = section.createEl("ul", { cls: "th-rows" });
      for (const t of g.items) {
        const focus = { key: "focus", label: "Focus", icon: FOCUS_ICON, onClick: () => void this.plugin.focusOn(t) };
        renderRow(list, this, t, today, [...(g.col === "done" || this.plugin.focusedTask()?.id === t.id ? [] : [focus]), moreAction(this, t)], { inline: false, project: false });
      }
    }
  }

  // ---------- navigation ----------

  private async openPath(path: string, line: number, pane: PaneType | boolean): Promise<void> {
    await this.plugin.openPath(path, line, pane);
  }
}
