import { ItemView, Keymap, Notice, Platform, TFile, debounce, moment, setIcon, type Events, type PaneType, type WorkspaceLeaf } from "obsidian";
import { TIMER_EVENT, type Timing } from "./bridge";
import type TaskHubPlugin from "./main";
import {
  BOARD_COLUMNS, PRIORITIES, PRIORITY_CYCLE, STATUSES, STATUS_ORDER, assertNever, countSubtasks,
  type BoardColumn, type Priority, type Project, type StatusKey, type Subtask, type Task,
} from "./model";
import { cheer, momentum, upNext, type Momentum } from "./momentum";
import { formatEst } from "./parse";
import { ALL, NO_PROJECT, TasksPane, type PaneHost } from "./tasks-pane";

const elapsed = (start: number): string => formatEst(Math.max(0, Math.floor((Date.now() - start) / 60000)));
const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const dayName = (iso: string): string => weekday.format(new Date(`${iso}T00:00:00`));

export const VIEW_TYPE = "task-hub-board";

type Mode = "tasks" | "board" | "projects";
const PAGE = 40;

interface Filters {
  query: string;
  project: string;
  priority: Priority | typeof ALL;
}

const EMPTY_HINT: Record<BoardColumn, string> = {
  open: "Nothing open. Write - [ ] in any note and it shows up here.",
  now: "Nothing to do now. Drag up to a few tasks here, or set their status to Do now.",
  doing: "Nothing in progress.",
  done: "Nothing finished yet. Your first win lands here.",
};

const dayFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
const formatDay = (iso: string): string => dayFmt.format(new Date(`${iso}T00:00:00`));

function byPriorityThenDue(a: Task, b: Task): number {
  const p = PRIORITIES[b.priority].rank - PRIORITIES[a.priority].rank;
  if (p !== 0) return p;
  if (a.due !== b.due) return a.due === null ? 1 : b.due === null ? -1 : a.due.localeCompare(b.due);
  return b.mtime - a.mtime;
}

export class TaskHubView extends ItemView {
  private mode: Mode = "tasks";
  private mobileCol: BoardColumn = "now";
  private filters: Filters = { query: "", project: ALL, priority: ALL };
  private readonly expanded = new Set<string>();
  private readonly limits = new Map<BoardColumn, number>();
  private unsubscribe: (() => void) | null = null;
  private readonly renderSoon = debounce(() => this.render(), 150, true);
  /** Tasks finished today at the last render; a rise means something was just finished (here or in a note). */
  private prevToday: number | null = null;
  private cheerText = "";
  private justFinished = false;
  private focusNext: string | null = null;
  private readonly pane: TasksPane;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: TaskHubPlugin) {
    super(leaf);
    const host: PaneHost = {
      plugin,
      rerender: () => this.render(),
      focusAfterRender: (key) => {
        this.focusNext = key;
      },
      query: () => this.filters.query,
      timing: () => this.timing(),
      isTiming: (t, cur) => this.isTiming(t, cur),
      startTask: (t) => this.startTask(t),
      changeStatus: (t, next) => this.changeStatus(t, next),
      openAt: (path, line, pane) => this.openPath(path, line, pane),
      showOnBoard: (project) => this.showProject(project),
    };
    this.pane = new TasksPane(host);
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
    this.unsubscribe = this.plugin.index.onChange(() => this.render());
    // a custom event, so it goes through the base Events type (Workspace extends Events)
    const events: Events = this.app.workspace;
    this.registerEvent(events.on(TIMER_EVENT, () => this.renderSoon()));
    // keep "timing 12m" fresh without redrawing the board
    this.registerInterval(window.setInterval(() => this.tickTimers(), 20000));
    this.render();
  }

  private tickTimers(): void {
    this.contentEl.querySelectorAll<HTMLElement>("[data-th-since]").forEach((el) => {
      const since = Number(el.dataset["thSince"]);
      if (Number.isFinite(since)) el.setText(`Timing · ${elapsed(since)}`);
    });
  }

  override async onClose(): Promise<void> {
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  /** Show one project's tasks and their steps. */
  showTasks(name: string): void {
    this.pane.select(name);
    this.mode = "tasks";
    this.render();
  }

  /** Show the board filtered to one project (used by the command palette and project cards). */
  showProject(name: string): void {
    this.filters = { ...this.filters, project: name };
    this.mode = "board";
    this.render();
  }

  // ---------- render root ----------

  private render(): void {
    const root = this.contentEl;
    const active = document.activeElement;
    const keepFocus = active instanceof HTMLElement && root.contains(active) ? active.dataset["fk"] : undefined;
    const caret = active instanceof HTMLInputElement ? active.selectionStart : null;
    const scroll = root.scrollTop;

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
        const retry = box.createEl("button", { text: "Try again", cls: "mod-cta" });
        retry.addEventListener("click", () => void this.plugin.index.rebuild());
        break;
      }
      case "ready":
        this.renderReady(root);
        break;
      default:
        assertNever(state);
    }

    root.scrollTop = scroll;
    const want = this.focusNext ?? keepFocus;
    this.focusNext = null;
    if (want) {
      const el = root.querySelector<HTMLElement>(`[data-fk="${CSS.escape(want)}"]`);
      el?.focus();
      if (el instanceof HTMLInputElement && el.type === "text" && caret !== null && want === keepFocus) el.setSelectionRange(caret, caret);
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

    if (tasks.length === 0 && projects.length === 0 && this.mode !== "tasks") {
      const box = root.createDiv({ cls: "th-message" });
      box.createEl("h3", { text: "No tasks found" });
      box.createEl("p", { text: "Write - [ ] something in any note, or check which folders Task Hub is allowed to read." });
      const btn = box.createEl("button", { text: "Open Task Hub settings", cls: "mod-cta" });
      btn.addEventListener("click", () => this.plugin.openSettings());
      return;
    }

    switch (this.mode) {
      case "tasks":
        this.pane.render(root, projects, tasks);
        break;
      case "board":
        this.renderMomentum(root, tasks);
        this.renderBoard(root, tasks);
        break;
      case "projects":
        this.renderProjects(root, projects, tasks);
        break;
      default:
        assertNever(this.mode);
    }
  }

  // ---------- toolbar ----------

  private renderToolbar(root: HTMLElement, projects: readonly Project[]): void {
    root.createEl("h2", { cls: "th-sr-only", text: this.mode === "tasks" ? "Tasks" : this.mode === "board" ? "Task board" : "Projects" });
    const bar = root.createDiv({ cls: "th-toolbar" });
    const tabs = bar.createDiv({ cls: "th-tabs", attr: { role: "group", "aria-label": "View" } });
    for (const [mode, label, icon] of [["tasks", "Tasks", "list-tree"], ["board", "Board", "kanban"], ["projects", "Projects", "folder-kanban"]] as const) {
      const b = tabs.createEl("button", { cls: "th-tab", attr: { "aria-pressed": String(this.mode === mode), "data-fk": `tab-${mode}` } });
      setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      b.createSpan({ text: label });
      b.addEventListener("click", () => {
        this.mode = mode;
        this.render();
      });
    }

    if (this.mode !== "projects") {
      const search = bar.createEl("label", { cls: "th-field th-search" });
      search.createSpan({ text: "Search tasks", cls: "th-sr-only" });
      const input = search.createEl("input", { type: "search", attr: { placeholder: this.mode === "tasks" ? "Search tasks and steps…" : "Search…", autocomplete: "off", "data-fk": "search" } });
      input.value = this.filters.query;
      input.addEventListener("input", () => {
        this.filters = { ...this.filters, query: input.value };
        this.renderSoon();
      });
    }

    if (this.mode === "board") {
      const proj = bar.createEl("label", { cls: "th-field" });
      proj.createSpan({ text: "Project", cls: "th-sr-only" });
      const ps = proj.createEl("select", { attr: { "data-fk": "filter-project" } });
      ps.createEl("option", { value: ALL, text: "All projects" });
      ps.createEl("option", { value: NO_PROJECT, text: "No project" });
      for (const p of [...projects].sort((a, b) => a.name.localeCompare(b.name))) ps.createEl("option", { value: p.name, text: p.name });
      ps.value = this.filters.project;
      ps.addEventListener("change", () => {
        this.filters = { ...this.filters, project: ps.value };
        this.render();
      });

      const pri = bar.createEl("label", { cls: "th-field" });
      pri.createSpan({ text: "Priority", cls: "th-sr-only" });
      const prs = pri.createEl("select", { attr: { "data-fk": "filter-priority" } });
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
    const add = actions.createEl("button", { cls: "mod-cta th-btn", attr: { "data-fk": "add" } });
    setIcon(add.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
    add.createSpan({ text: "Add task" });
    add.addEventListener("click", () => {
      if (this.mode !== "tasks") return this.plugin.openQuickAdd();
      this.focusNext = "tp-add";
      this.render();
    });

    const rescan = actions.createEl("button", { cls: "th-btn th-icon-btn", attr: { "aria-label": "Rescan vault", "data-fk": "rescan" } });
    setIcon(rescan, "refresh-cw");
    rescan.addEventListener("click", () => void this.plugin.index.rebuild());
  }

  // ---------- momentum: small wins made visible ----------

  private timing(): Timing | null {
    return this.plugin.workOs()?.current() ?? null;
  }

  private isTiming(t: Task, cur: Timing | null): boolean {
    if (!cur) return false;
    return t.kind === "note" ? cur.path === t.path : cur.label === t.title;
  }

  private renderMomentum(root: HTMLElement, tasks: readonly Task[]): void {
    const s = this.plugin.settings;
    const m: Momentum = momentum(tasks, s.dailyTarget);
    if (this.prevToday !== null && m.today > this.prevToday && s.celebrate) {
      this.cheerText = cheer(m);
      this.justFinished = true;
    }
    this.prevToday = m.today;

    const box = root.createEl("section", { cls: "th-momentum", attr: { "aria-label": "Momentum" } });

    // today against the target: the goal gets closer with every tick
    const goal = box.createDiv({ cls: `th-m-goal${m.today >= m.target ? " is-met" : ""}` });
    const shown = Math.min(Math.max(m.target, m.today), 10);
    const pips = goal.createDiv({ cls: "th-pips", attr: { role: "img", "aria-label": `${m.today} of ${m.target} tasks done today` } });
    for (let i = 0; i < shown; i++) {
      const filled = i < m.today;
      const pop = filled && i === Math.min(m.today, shown) - 1 && this.justFinished;
      pips.createSpan({ cls: `th-pip${filled ? " is-on" : ""}${i >= m.target ? " is-bonus" : ""}${pop ? " is-new" : ""}` });
    }
    goal.createEl("p", {
      cls: "th-m-label",
      text: m.today === 0 ? `0 of ${m.target} today · start with one small task` : m.today >= m.target ? `${m.today} done today · target reached 🎯` : `${m.today} of ${m.target} done today`,
    });

    const streak = box.createEl("p", { cls: `th-m-streak${m.streakAtRisk ? " is-risk" : ""}` });
    streak.setText(
      m.streak === 0 ? "Finish one task to start a streak"
        : m.streakAtRisk ? `🔥 ${m.streak}-day streak · finish one today to keep it`
          : `🔥 ${m.streak}-day streak`,
    );

    const max = Math.max(1, ...m.week.map((d) => d.count));
    const total = m.week.reduce((a, d) => a + d.count, 0);
    const week = box.createDiv({
      cls: "th-m-week",
      attr: { role: "img", "aria-label": `Last 7 days: ${m.week.map((d) => `${dayName(d.date)} ${d.count}`).join(", ")}. ${total} in all.` },
    });
    for (const d of m.week) {
      const col = week.createDiv({ cls: "th-m-day" });
      const bar = col.createDiv({ cls: `th-m-bar${d.count > 0 ? " is-on" : ""}` });
      bar.style.height = `${Math.round((d.count / max) * 100)}%`;
      col.createSpan({ cls: "th-m-dayname", text: dayName(d.date).slice(0, 2), attr: { "aria-hidden": "true" } });
    }
    week.createSpan({ cls: "th-m-weektotal", text: `${total} this week` });

    this.renderNext(box, tasks);

    const live = box.createEl("p", { cls: "th-m-cheer", attr: { role: "status", "aria-live": "polite" } });
    if (this.justFinished && this.cheerText) live.setText(this.cheerText);
    this.justFinished = false;
  }

  /** One clear next move: what is being timed, or the single task suggested next. */
  private renderNext(box: HTMLElement, tasks: readonly Task[]): void {
    const wos = this.plugin.workOs();
    const cur = this.timing();
    const next = box.createDiv({ cls: "th-m-next" });
    if (cur) {
      next.addClass("is-timing");
      next.createSpan({ cls: "th-label", text: "Working on" });
      next.createEl("strong", { text: cur.label || cur.title });
      next.createSpan({ cls: "th-chip th-chip-timing", text: `Timing · ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
      if (cur.intent) next.createEl("p", { cls: "th-m-intent", text: `🎯 Intention: ${cur.intent}` });
      const stop = next.createEl("button", { cls: "th-btn", attr: { "aria-label": "Stop the timer" } });
      setIcon(stop.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "square");
      stop.createSpan({ text: "Stop" });
      stop.addEventListener("click", () => void wos?.stop());
      return;
    }
    const t = upNext(tasks, moment().format("YYYY-MM-DD"));
    if (!t) {
      next.createSpan({ cls: "th-label", text: "All clear. Nothing open." });
      return;
    }
    next.createSpan({ cls: "th-label", text: "Up next" });
    const title = next.createEl("button", { cls: "th-title th-m-next-title", text: t.title, attr: { title: `Open ${t.sourceName}` } });
    title.addEventListener("click", (e: MouseEvent) => void this.openTask(t, Keymap.isModEvent(e)));
    if (t.estMinutes) next.createSpan({ cls: "th-chip", text: `⏱ ${formatEst(t.estMinutes)}` });
    if (wos) {
      const go = next.createEl("button", { cls: "mod-cta th-btn", attr: { "aria-label": `Start the timer on ${t.title}` } });
      setIcon(go.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "play");
      go.createSpan({ text: "Start" });
      go.addEventListener("click", () => void this.startTask(t));
    } else if (t.status === "open") {
      const now = next.createEl("button", { cls: "th-btn", text: "Move to Do now" });
      now.addEventListener("click", () => void this.changeStatus(t, "now"));
    }
  }

  /** Starting is the hard part: one click from intention to a running timer, and the card moves to In progress. */
  private async startTask(t: Task): Promise<void> {
    const wos = this.plugin.workOs();
    if (!wos) return;
    if (t.kind === "inline" && (t.status === "open" || t.status === "now")) await this.plugin.writer.setStatus(t, "doing");
    await wos.start(t.kind === "note" ? t.path : null, t.kind === "note" ? "" : t.title);
  }

  private async changeStatus(t: Task, next: StatusKey): Promise<void> {
    const before = t.status;
    const result = await this.plugin.writer.setStatus(t, next);
    if (result !== "applied" || next !== "done") return;
    // a way back makes finishing feel safe
    const frag = createFragment((f) => {
      f.createSpan({ text: `✔ “${t.title}” done. ` });
      const undo = f.createEl("button", { text: "Undo" });
      undo.addEventListener("click", () => {
        const fresh = this.plugin.index.tasks().find((x) => x.id === t.id);
        if (fresh) void this.plugin.writer.setStatus(fresh, before);
        notice.hide();
      });
    });
    const notice = new Notice(frag, 6000);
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

  private renderBoard(root: HTMLElement, all: readonly Task[]): void {
    const s = this.plugin.settings;
    const cutoff = moment().subtract(s.doneDays, "days");
    const cutoffIso = cutoff.format("YYYY-MM-DD");
    const today = moment().format("YYYY-MM-DD");
    const byId = new Map(all.map((t) => [t.id, t]));
    const visible = all.filter((t) => this.matches(t));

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
      h.createSpan({ text: col === "done" ? `Done · last ${s.doneDays} days` : STATUSES[col].label });
      h.createSpan({ cls: "th-count", text: String(items.length) });

      const est = items.reduce((sum, t) => sum + (t.estMinutes ?? 0), 0);
      if (est > 0 && col !== "done") head.createSpan({ cls: "th-col-est", text: `≈ ${formatEst(est)}` });
      if (col === "now" && items.length > s.wipLimit) {
        head.createEl("p", { cls: "th-warn", text: `Over your limit: ${items.length} of ${s.wipLimit}. Move some back to Open.`, attr: { role: "status" } });
      }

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
        if (task && task.status !== col) void this.changeStatus(task, col);
      });

      const list = section.createDiv({ cls: "th-cards" });
      if (items.length === 0) {
        list.createEl("p", { cls: "th-empty", text: EMPTY_HINT[col] });
        continue;
      }
      const limit = this.limits.get(col) ?? PAGE;
      const cur = this.timing();
      for (const t of items.slice(0, limit)) this.renderCard(list, t, today, cur);
      if (items.length > limit) {
        const more = section.createEl("button", { cls: "th-more", text: `Show ${Math.min(PAGE, items.length - limit)} more of ${items.length - limit}`, attr: { "data-fk": `more-${col}` } });
        more.addEventListener("click", () => {
          this.limits.set(col, limit + PAGE);
          this.render();
        });
      }
    }
  }

  private renderCard(parent: HTMLElement, task: Task, today: string, cur: Timing | null): void {
    const timing = this.isTiming(task, cur);
    // Drag is a desktop shortcut only; on touch it fights scrolling. The status menu works everywhere.
    const card = parent.createEl("article", {
      cls: `th-card th-pri-${task.priority} is-${task.status}${timing ? " is-timing" : ""}`,
      attr: { draggable: String(!Platform.isMobile) },
    });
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
    check.addEventListener("change", () => void this.changeStatus(task, check.checked ? "done" : "open"));

    const title = head.createEl("button", { cls: "th-title", attr: { "data-fk": `open-${task.id}`, title: `Open ${task.sourceName}` } });
    if (task.kind === "note") setIcon(title.createSpan({ cls: "th-icon th-note-icon", attr: { "aria-label": "Task note" } }), "file-text");
    title.createSpan({ text: task.title });
    title.addEventListener("click", (e: MouseEvent) => void this.openTask(task, Keymap.isModEvent(e)));

    const wos = this.plugin.workOs();
    if (wos && task.status !== "done" && task.status !== "cancelled") {
      const play = head.createEl("button", {
        cls: `th-btn th-icon-btn th-play${timing ? " is-on" : ""}`,
        attr: { "aria-label": timing ? `Stop the timer on ${task.title}` : `Start the timer on ${task.title}`, "data-fk": `play-${task.id}` },
      });
      setIcon(play, timing ? "square" : "play");
      play.addEventListener("click", () => void (timing ? wos.stop() : this.startTask(task)));
    }

    const meta = card.createDiv({ cls: "th-meta" });
    if (timing && cur) meta.createSpan({ cls: "th-chip th-chip-timing", text: `Timing · ${elapsed(cur.start)}`, attr: { "data-th-since": String(cur.start) } });
    if (timing && cur?.intent) card.createEl("p", { cls: "th-card-intent", text: `🎯 ${cur.intent}` });
    const pri = meta.createEl("button", {
      cls: `th-chip th-chip-pri th-pri-${task.priority}`,
      text: task.priority === "none" ? "Priority" : PRIORITIES[task.priority].label,
      attr: { "aria-label": `Priority: ${PRIORITIES[task.priority].label}. Change priority`, "data-fk": `pri-${task.id}` },
    });
    pri.addEventListener("click", () => {
      const i = PRIORITY_CYCLE.indexOf(task.priority);
      void this.plugin.writer.setPriority(task, PRIORITY_CYCLE[(i + 1) % PRIORITY_CYCLE.length] ?? "none");
    });

    if (task.due) {
      const overdue = task.due < today && task.status !== "done";
      const text = overdue ? `Overdue · ${formatDay(task.due)}` : task.due === today ? "Due today" : `Due ${formatDay(task.due)}`;
      meta.createSpan({ cls: `th-chip${overdue ? " th-chip-overdue" : ""}`, text });
    }
    if (task.estMinutes) meta.createSpan({ cls: "th-chip", text: `⏱ ${formatEst(task.estMinutes)}` });
    if (task.project && this.filters.project !== task.project) {
      const p = meta.createEl("button", { cls: "th-chip th-chip-project", text: task.project, attr: { "aria-label": `Show only project ${task.project}` } });
      p.addEventListener("click", () => this.showProject(task.project ?? ALL));
    }
    if (task.sourceName !== task.project && task.sourceName !== task.title) meta.createSpan({ cls: "th-source", text: task.sourceName });

    const foot = card.createDiv({ cls: "th-card-foot" });
    const statusLabel = foot.createEl("label", { cls: "th-field th-status" });
    statusLabel.createSpan({ text: "Status", cls: "th-sr-only" });
    const status = statusLabel.createEl("select", { attr: { "data-fk": `status-${task.id}` } });
    for (const s of STATUS_ORDER) status.createEl("option", { value: s, text: STATUSES[s].label });
    status.value = task.status;
    status.addEventListener("change", () => {
      const next = STATUS_ORDER.find((s) => s === status.value);
      if (next && next !== task.status) void this.changeStatus(task, next);
    });

    const prog = countSubtasks(task.subtasks);
    if (prog.total > 0) {
      const open = this.expanded.has(task.id);
      const toggle = foot.createEl("button", { cls: "th-sub-toggle", attr: { "aria-expanded": String(open), "data-fk": `subs-${task.id}` } });
      setIcon(toggle.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
      toggle.createSpan({ text: `${prog.done}/${prog.total} subtasks${prog.doing > 0 ? ` · ${prog.doing} active` : ""}` });
      toggle.addEventListener("click", () => {
        if (this.expanded.has(task.id)) this.expanded.delete(task.id);
        else this.expanded.add(task.id);
        this.render();
      });
      const bar = card.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": "Subtasks done", "aria-valuemin": "0", "aria-valuemax": String(prog.total), "aria-valuenow": String(prog.done) } });
      bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round((prog.done / prog.total) * 100)}%`;
      if (open) this.renderSubtasks(card, task.path, task.subtasks);
    }
  }

  private renderSubtasks(parent: HTMLElement, path: string, nodes: readonly Subtask[]): void {
    const ul = parent.createEl("ul", { cls: "th-subtasks" });
    for (const n of nodes) {
      const li = ul.createEl("li", { cls: `th-sub is-${n.status}` });
      const row = li.createEl("label", { cls: "th-sub-row" });
      const cb = row.createEl("input", { type: "checkbox", attr: { "data-fk": `sub-${path}::${n.line}` } });
      cb.checked = n.status === "done";
      row.createSpan({ cls: "th-sub-text", text: n.text });
      if (n.status === "now" || n.status === "doing" || n.status === "cancelled") row.createSpan({ cls: `th-tag th-tag-${n.status}`, text: STATUSES[n.status].label });
      cb.addEventListener("change", () => void this.plugin.writer.setSubtaskStatus(path, n.line, n.raw, cb.checked ? "done" : "open"));
      if (n.children.length > 0) this.renderSubtasks(li, path, n.children);
    }
  }

  // ---------- projects ----------

  private renderProjects(root: HTMLElement, projects: readonly Project[], tasks: readonly Task[]): void {
    const live = (p: Project): Task[] => p.tasks.filter((t) => t.status !== "cancelled");
    const activeCount = (p: Project): number => p.tasks.filter((t) => t.status === "now" || t.status === "doing").length;
    const openCount = (p: Project): number => p.tasks.filter((t) => t.status === "open").length;
    const sorted = [...projects].sort((a, b) => activeCount(b) - activeCount(a) || openCount(b) - openCount(a) || a.name.localeCompare(b.name));

    const grid = root.createDiv({ cls: "th-projects" });
    for (const p of sorted) {
      const all = live(p);
      const done = all.filter((t) => t.status === "done").length;
      const card = grid.createEl("article", { cls: "th-project", attr: { "aria-labelledby": `th-p-${CSS.escape(p.name)}` } });
      card.createEl("h3", { text: p.name, attr: { id: `th-p-${CSS.escape(p.name)}` } });

      const counts = card.createEl("p", { cls: "th-project-counts" });
      counts.setText(
        all.length === 0
          ? "No tasks yet"
          : `${openCount(p)} open · ${p.tasks.filter((t) => t.status === "now").length} do now · ${p.tasks.filter((t) => t.status === "doing").length} in progress · ${done} done`,
      );

      if (all.length > 0) {
        const bar = card.createDiv({ cls: "th-progress", attr: { role: "progressbar", "aria-label": `${p.name} progress`, "aria-valuemin": "0", "aria-valuemax": String(all.length), "aria-valuenow": String(done) } });
        bar.createDiv({ cls: "th-progress-fill" }).style.width = `${Math.round((done / all.length) * 100)}%`;
      }

      const next = p.tasks.filter((t) => t.status === "now" || t.status === "doing" || t.status === "open").sort(byPriorityThenDue)[0];
      const nextEl = card.createEl("p", { cls: "th-project-next" });
      if (next) {
        nextEl.createSpan({ cls: "th-label", text: "Next: " });
        nextEl.createSpan({ text: next.title });
      } else {
        nextEl.addClass("th-warn");
        nextEl.setText("No next action. Add one, or archive this project.");
      }

      const actions = card.createDiv({ cls: "th-project-actions" });
      const tasksBtn = actions.createEl("button", { cls: "th-btn mod-cta", text: "Tasks and steps", attr: { "data-fk": `proj-tasks-${p.name}` } });
      tasksBtn.addEventListener("click", () => this.showTasks(p.name));
      const show = actions.createEl("button", { cls: "th-btn", text: "Show on board", attr: { "data-fk": `proj-show-${p.name}` } });
      show.addEventListener("click", () => this.showProject(p.name));
      const notePath = p.notePath;
      if (notePath) {
        const open = actions.createEl("button", { cls: "th-btn", text: "Open note", attr: { "data-fk": `proj-open-${p.name}` } });
        open.addEventListener("click", (e: MouseEvent) => void this.openPath(notePath, -1, Keymap.isModEvent(e)));
      }
    }

    const unfiled = tasks.filter((t) => t.project === null && t.status !== "done" && t.status !== "cancelled").length;
    if (unfiled > 0) {
      const card = grid.createEl("article", { cls: "th-project th-project-unfiled" });
      card.createEl("h3", { text: "Not in a project" });
      card.createEl("p", { cls: "th-project-counts", text: `${unfiled} open tasks from journals and other notes` });
      const show = card.createEl("button", { cls: "th-btn", text: "Show on board" });
      show.addEventListener("click", () => this.showProject(NO_PROJECT));
    }
  }

  // ---------- navigation ----------

  private async openTask(task: Task, pane: PaneType | boolean): Promise<void> {
    await this.openPath(task.path, task.kind === "inline" ? task.line : -1, pane);
  }

  private async openPath(path: string, line: number, pane: PaneType | boolean): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) return;
    const leaf = this.app.workspace.getLeaf(pane === false ? "tab" : pane);
    await leaf.openFile(file, line >= 0 ? { eState: { line } } : {});
  }
}
