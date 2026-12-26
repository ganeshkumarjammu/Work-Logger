import { Keymap, Notice, moment, setIcon } from "obsidian";
import type TaskHubPlugin from "./main";
import { dateButton, dayChip } from "./date-pick";
import { blossom, cheer } from "../../shared/bloom";
import { tickPlace } from "./celebrate";
import { belongs, whatOf } from "./diary";
import { kindIcon } from "./focus-modals";
import { todayTasks } from "./insight";
import { PRIORITIES, PRIORITY_CYCLE, PRIORITY_ICON, STATUSES, STATUS_ICON, cleanFieldText, countSubtasks, type BoardColumn, type Priority, type StatusKey, type Subtask, type Task, type Undo } from "./model";
import { openEntries } from "./move-menu";
import { formatDays, formatEst, formatTaskTime } from "./parse";
import { timeSelect } from "./time-select";

export type Mode = "today" | "calendar" | "plan" | "year" | "review" | "board" | "projects" | "project";

/** What a screen needs from the view that hosts it. */
export interface PaneHost {
  plugin: TaskHubPlugin;
  refresh(): void;
  go(mode: Mode): void;
  /** Runs a change and offers Undo for it. Resolves to false if nothing was written. */
  act(label: string, run: () => Promise<Undo | null>, celebrate?: boolean): Promise<boolean>;
}

export interface RowAction {
  key: string;
  label: string;
  icon?: string;
  /** The one thing to do next. At most one per screen. */
  primary?: boolean;
  /** A filled button, for choices of equal weight. Without it a button is plain text. */
  soft?: boolean;
  /** Show only the icon; the label is still read out and shown on hover. */
  iconOnly?: boolean;
  /** Gets the button, so a menu can open under it. */
  onClick: (at: HTMLElement) => void;
}

export const todayIso = (): string => moment().format("YYYY-MM-DD");

const dayFmt = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short" });
export const formatDate = (iso: string): string => dayFmt.format(new Date(`${iso}T00:00:00`));

export function button(parent: HTMLElement, fk: string, a: Omit<RowAction, "key">, ariaLabel?: string): HTMLButtonElement {
  const label = ariaLabel ?? (a.iconOnly ? a.label : undefined);
  const b = parent.createEl("button", {
    cls: `th-btn${a.primary ? " mod-cta" : ""}${a.soft ? " is-soft" : ""}${a.iconOnly ? " th-icon-btn" : ""}`,
    attr: { type: "button", "data-fk": fk, ...(label ? { "aria-label": label } : {}) },
  });
  if (a.icon) setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), a.icon);
  if (!a.iconOnly) b.createSpan({ text: a.label });
  b.addEventListener("click", () => a.onClick(b));
  return b;
}

/** What the task is, at a glance, and the way to it: a page opens the task note, a tick box opens its note at that line. */
export function kindMark(parent: HTMLElement, host: PaneHost, task: Task): void {
  const does = task.kind === "note" ? "Open the task note" : `Open this checkbox in “${task.sourceName}”`;
  const b = parent.createEl("button", { cls: "th-btn th-icon-btn th-open-note", attr: { type: "button", "aria-label": `${does}: ${task.title}`, title: `${does}. Ctrl+click for a new tab`, "data-fk": `note-${task.id}` } });
  setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), kindIcon(task));
  b.addEventListener("click", (e: MouseEvent) => void host.plugin.openTask(task, Keymap.isModEvent(e)));
}

/** The flag: shows the priority, and one tap changes it. */
export function priorityButton(parent: HTMLElement, host: PaneHost, task: Task): void {
  const name = task.priority === "none" ? "No priority" : `${PRIORITIES[task.priority].label} priority`;
  const b = parent.createEl("button", { cls: `th-btn th-icon-btn th-prio is-${task.priority}`, attr: { type: "button", "aria-label": `${name}. Change the priority of “${task.title}”`, title: `${name}. Tap to change`, "data-fk": `prio-${task.id}`, "aria-haspopup": "menu" } });
  setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), PRIORITY_ICON[task.priority]);
  b.addEventListener("click", () => openEntries(b, PRIORITY_CYCLE.map((p) => ({ title: p === "none" ? "No priority" : PRIORITIES[p].label, icon: PRIORITY_ICON[p], checked: p === task.priority, run: () => setPriority(host, task, p) }))));
}

export function statusMark(parent: HTMLElement, status: StatusKey): void {
  const el = parent.createSpan({ cls: `th-status is-${status}`, attr: { title: STATUSES[status].label } });
  setIcon(el.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), STATUS_ICON[status]);
  el.createSpan({ cls: "th-status-name", text: STATUSES[status].label });
}

/** How long the whole task takes, start to finish. Not "how much of it today": Today works that out from what's left. */
export function taskTime(parent: HTMLElement, host: PaneHost, task: Task): void {
  const set = (label: string, patch: { estMinutes: number | null } | { estDays: number }): void => void host.act(label, () => host.plugin.apply(task, patch));
  const wrap = parent.createDiv({ cls: "th-timed" });
  if (task.estMinutes) wrap.createSpan({ text: "Whole task", attr: { "aria-hidden": "true" } });
  timeSelect(wrap, {
    app: host.plugin.app, fk: `time-${task.id}`, question: "How long will the whole task take?", placeholder: "How long?", minutes: task.estMinutes,
    days: { value: task.estDays, onSet: (d) => set(`Whole task: ${formatDays(d)}`, { estDays: d }) },
    onClear: () => set("Time removed", { estMinutes: null }),
    onSet: (m) => set(`Whole task: ${formatEst(m)}`, { estMinutes: m }),
  });
}

/** "20m done, 40m left", once a task with a time has been worked on. */
function progress(task: Task): string {
  if (!task.spentMinutes) return "";
  const done = `${formatEst(task.spentMinutes)} done`;
  if (!task.estMinutes) return done;
  const left = task.estMinutes - task.spentMinutes;
  return left > 0 ? `${done}, ${formatEst(left)} left` : `${done}, ${formatEst(task.estMinutes)} planned`;
}

/** Rows opened by hand. They stay open while the screen is drawn again. */
const openRows = new Set<string>();

export interface LineRow {
  row: HTMLElement;
  /** Small facts, mostly icons, between the name and the buttons. */
  facts: HTMLElement;
  side: HTMLElement;
  /** Shown only when the row is open. */
  meta: HTMLElement;
  more: HTMLElement;
  /** Draws what's only worth drawing once the row is open. */
  whenOpen(fill: () => void): void;
}

/** One line: tick, name, facts, buttons. A click on the name opens the rest under it. */
export function lineRow(parent: HTMLElement, key: string, name: string, before: (line: HTMLElement) => void, onModClick?: (e: MouseEvent) => void): LineRow {
  const row = parent.createEl("li", { cls: "th-row" });
  const line = row.createDiv({ cls: "th-line" });
  before(line);
  const moreId = `th-more-${key}`.replace(/\s+/g, "-");
  const title = line.createEl("button", { cls: "th-row-title", attr: { type: "button", title: name, "aria-controls": moreId, "data-fk": `row-open-${key}` } });
  setIcon(title.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "chevron-right");
  title.createSpan({ cls: "th-row-name", text: name });
  const facts = line.createDiv({ cls: "th-facts" });
  const side = line.createDiv({ cls: "th-row-side" });
  const more = row.createDiv({ cls: "th-row-more", attr: { id: moreId } });
  const meta = more.createDiv({ cls: "th-row-meta" });
  let fill: (() => void) | null = null;
  const fillOnce = (): void => {
    if (!openRows.has(key)) return;
    fill?.();
    fill = null;
  };
  const paint = (): void => {
    const on = openRows.has(key);
    title.setAttr("aria-expanded", String(on));
    row.toggleClass("is-expanded", on);
    more.toggleAttribute("hidden", !on);
    fillOnce();
  };
  title.addEventListener("click", (e: MouseEvent) => {
    if (onModClick && Keymap.isModEvent(e)) {
      onModClick(e);
      return;
    }
    if (!openRows.delete(key)) openRows.add(key);
    paint();
  });
  paint();
  return { row, facts, side, meta, more, whenOpen: (f) => {
    fill = f;
    fillOnce();
  } };
}

/** An icon with a word or two. The whole sentence is read out and shown on hover. */
export function fact(parent: HTMLElement, icon: string, short: string, whole: string, cls = ""): HTMLElement {
  const el = parent.createSpan({ cls: `th-fact ${cls}`.trim(), attr: { title: whole } });
  setIcon(el.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
  if (short) el.createSpan({ text: short, attr: { "aria-hidden": "true" } });
  el.createSpan({ cls: "th-sr-only", text: whole });
  return el;
}

/** `project: false` on a project's own page. `inline`: the time is asked in the line itself, for screens where setting it is the job. */
export function renderRow(parent: HTMLElement, host: PaneHost, task: Task, today: string, actions: readonly RowAction[], opts: { inline: boolean; project?: boolean } = { inline: false }): LineRow {
  const r = lineRow(parent, task.id, task.title, (line) => {
    const check = line.createEl("input", { type: "checkbox", cls: "th-check", attr: { "aria-label": `Mark “${task.title}” done`, "data-fk": `row-check-${task.id}` } });
    check.checked = task.status === "done";
    check.addEventListener("change", () => setStatus(host, task, check.checked ? "done" : "open", check.checked ? "Done" : "Reopened"));
    kindMark(line, host, task);
  }, (e) => void host.plugin.openTask(task, Keymap.isModEvent(e)));
  r.row.addClass(`is-${task.status}`);
  if (opts.inline) r.row.addClass("has-tools");

  const late = task.due !== null && task.due < today && task.status !== "done";
  const due = task.due === null ? "" : late ? `Overdue since ${formatDate(task.due)}` : task.due === today ? "Due today" : `Due ${formatDate(task.due)}`;
  const planned = task.scheduled && task.scheduled > today ? `Planned ${formatDate(task.scheduled)}` : "";
  const from = task.project ?? task.sourceName;
  if (opts.project !== false && !opts.inline && from !== task.title) fact(r.facts, task.project ? "folder" : "file-text", from, task.project ? `Project: ${from}` : `In the note ${from}`, "th-from");
  const steps = countSubtasks(task.subtasks);
  if (steps.total > 0) fact(r.facts, "list-tree", `${steps.done}/${steps.total}`, `${steps.done} of ${steps.total} steps done`, "th-steps");
  const time = formatTaskTime(task);
  if (time && !opts.inline) fact(r.facts, "clock", time, `Whole task: ${time}`, "th-est");
  const short = task.due ? `due ${task.due === today ? "today" : formatDate(task.due)}` : planned && task.scheduled ? formatDate(task.scheduled) : "";
  const whole = [due, planned].filter((x) => x !== "").join(", ") || "Set a date";
  const live = task.status !== "done";
  if (live) dateButton(r.facts, host, task, { fk: "row-date", short, whole, cls: late ? "th-late" : short === "" ? "is-unset" : "" });
  else if (short) fact(r.facts, "calendar", short, whole);

  if (task.status !== "done") statusMark(r.meta, task.status);
  if (live) dateButton(r.meta, host, task, { fk: "row-date-more", short: whole, whole, cls: late ? "th-late" : "" });
  for (const b of [live ? "" : whole === "Set a date" ? "" : whole, from === task.title ? "" : from, progress(task)]) if (b) r.meta.createSpan({ text: b });
  if (task.why) r.meta.createSpan({ cls: "th-row-why", text: `Why: ${task.why}` });
  taskTime(opts.inline ? r.side : r.meta, host, task);

  r.whenOpen(() => stepList(r.more.createDiv({ cls: "th-row-steps" }), host, task));
  priorityButton(r.side, host, task);
  for (const a of actions) button(r.side, `row-${a.key}-${task.id}`, a, `${a.label}: ${task.title}`);
  return r;
}

/** A task's steps, and a box to add one. */
export function stepList(parent: HTMLElement, host: PaneHost, task: Task): void {
  if (task.subtasks.length > 0) renderSteps(parent, host, task, task.subtasks);
  if (task.status !== "done") renderAddBox(parent, `addsub-${task.id}`, "Add a step…", `Add a step to “${task.title}”`, (text) => host.plugin.writer.addSubtask(task, text), null);
}

/** Time on a step, the steps inside it included. */
function stepMinutes(host: PaneHost, task: Task, step: string): number {
  const mine = host.plugin.focusLog.sessions.filter((s) => belongs(s, task)).map((s) => ({ what: whatOf(s.name, task.title), minutes: s.minutes }));
  const name = cleanFieldText(step);
  return mine.filter((s) => s.what === name || s.what.startsWith(`${name} › `)).reduce((n, s) => n + s.minutes, 0);
}

/** The steps under a task, each with its own tick. */
export function renderSteps(parent: HTMLElement, host: PaneHost, task: Task, nodes: readonly Subtask[], above = ""): void {
  const { path } = task;
  const ul = parent.createEl("ul", { cls: "th-subtasks" });
  for (const n of nodes) {
    const name = above ? `${above} › ${n.text}` : n.text;
    const li = ul.createEl("li", { cls: `th-sub is-${n.status}` });
    const row = li.createEl("label", { cls: "th-sub-row" });
    const cb = row.createEl("input", { type: "checkbox", attr: { "data-fk": `sub-${path}::${n.line}` } });
    cb.checked = n.status === "done";
    row.createSpan({ cls: "th-sub-text", text: n.text });
    if (n.status === "now" || n.status === "doing" || n.status === "cancelled") row.createSpan({ cls: `th-tag th-tag-${n.status}`, text: STATUSES[n.status].label });
    const minutes = stepMinutes(host, task, name);
    if (minutes > 0) row.createSpan({ cls: "th-tag", text: formatEst(minutes) });
    cb.addEventListener("change", () => {
      // A step is a small win: one blossom, and no card in the way of the next one.
      if (cb.checked && host.plugin.settings.celebrate) blossom(cb.ownerDocument, cb.getBoundingClientRect());
      void host.plugin.writer.setSubtaskStatus(path, n.line, n.raw, cb.checked ? "done" : "open");
    });
    if (n.children.length > 0) renderSteps(li, host, task, n.children, name);
  }
}

export function setStatus(host: PaneHost, task: Task, status: StatusKey, label: string): void {
  if (status !== "done") {
    void host.act(`${label}: ${task.title}`, () => host.plugin.apply(task, { status }));
    return;
  }
  const doc = activeDocument;
  const at = tickPlace(doc, task.id);
  const day = dayAfter(host, task);
  void host.act(doneLabel(host, task, day), () => host.plugin.apply(task, { status }), true).then((ok) => {
    if (!ok || !host.plugin.settings.celebrate) return;
    const total = day.done + day.left;
    // The day's three done, or everything done, is worth more than one more tick.
    const all = day.left === 0;
    const full = day.done === host.plugin.settings.wipLimit;
    cheer(doc, at, {
      head: all ? "Everything for today is done!" : full ? `${day.done} done. A full day's work!` : `${day.done} of ${total} done`,
      what: task.title, note: task.why ? `For: ${task.why}` : "", from: (day.done - 1) / total, to: day.done / total, big: all || full,
    });
  });
}

export function setPriority(host: PaneHost, task: Task, p: Priority): void {
  if (p !== task.priority) void host.act(`${p === "none" ? "No priority" : `${PRIORITIES[p].label} priority`}: ${task.title}`, () => host.plugin.writer.setPriority(task, p));
}

/** Today's tasks: finished today, and still to go. */
export function dayCount(all: readonly Task[], today: string, staleDays: number): { done: number; left: number } {
  return { done: all.filter((t) => t.status === "done" && t.completedOn === today).length, left: todayTasks(all, today, staleDays).length };
}

function dayAfter(host: PaneHost, task: Task): { done: number; left: number } {
  const d = dayCount(host.plugin.index.tasks().filter((t) => t.id !== task.id), todayIso(), host.plugin.settings.staleDays);
  return { done: d.done + 1, left: d.left };
}

/** What you just did, how far that brings the day, and what it was for. True things only: that's the reward that lasts. */
function doneLabel(host: PaneHost, task: Task, d: { done: number; left: number }): string {
  const day = d.left === 0 ? "Everything for today is done." : d.done === host.plugin.settings.wipLimit ? `That's ${d.done} done today, a full day's work. ${d.left} left.` : `${d.done} done today, ${d.left} left.`;
  return `Done: ${task.title}. ${day}${task.why ? ` You did it for: ${task.why}` : ""}`;
}

/** A section that opens and closes with a tap on its name, and stays that way. Closed, it still says how much is inside. */
export function foldSection(parent: HTMLElement, host: PaneHost, o: { key: string; title: string; count: string; tone: BoardColumn }): HTMLElement {
  const isShut = (): boolean => host.plugin.settings.folded.includes(o.key);
  const id = `th-fold-${o.key}`;
  const sec = parent.createEl("section", { cls: `th-fold th-box is-${o.tone}`, attr: { "aria-labelledby": `${id}-h` } });
  const head = sec.createEl("h3", { attr: { id: `${id}-h` } }).createEl("button", { cls: "th-fold-btn", attr: { type: "button", "aria-controls": id, "data-fk": `fold-${o.key}` } });
  setIcon(head.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "chevron-right");
  head.createSpan({ text: o.title });
  if (o.count) head.createSpan({ cls: "th-count", text: o.count });
  const body = sec.createDiv({ cls: "th-fold-body", attr: { id } });
  const paint = (): void => {
    head.setAttr("aria-expanded", String(!isShut()));
    body.toggleAttribute("hidden", isShut());
  };
  head.addEventListener("click", () => {
    const rest = host.plugin.settings.folded.filter((k) => k !== o.key);
    host.plugin.settings = { ...host.plugin.settings, folded: isShut() ? rest : [...rest, o.key] };
    void host.plugin.saveStats();
    // Only hidden, not drawn again: a half-typed task is still there when you open it.
    paint();
  });
  paint();
  return body;
}

/** Half-typed tasks: a change in the vault redraws the screen, and must not eat them. */
const drafts = new Map<string, string>();

/** One text box, a day to pick, and Add. Enter adds; the box stays focused for the next one. `start` is the day it's for; null for steps, which have no day. */
export function renderAddBox(parent: HTMLElement, fk: string, placeholder: string, label: string, add: (text: string, day: string) => Promise<void>, start: string | null): HTMLElement {
  const form = parent.createEl("form", { cls: `th-addbox${start === null ? " is-step" : ""}`, attr: { novalidate: "" } });
  const line = form.createDiv({ cls: "th-addbox-line" });
  const wrap = line.createEl("label", { cls: "th-addbox-field" });
  wrap.createSpan({ cls: "th-sr-only", text: label });
  const input = wrap.createEl("input", { type: "text", attr: { placeholder, autocomplete: "off", enterkeyhint: "done", "data-fk": fk } });
  const draft = `${fk}|${start ?? ""}`;
  input.value = drafts.get(draft) ?? "";
  input.addEventListener("input", () => (input.value === "" ? drafts.delete(draft) : drafts.set(draft, input.value)));
  const chip = start === null ? null : dayChip(line, fk, start);
  const btn = line.createEl("button", { type: "submit", cls: `th-btn ${start === null ? "th-icon-btn" : "th-addbox-go"}`, attr: { "aria-label": label } });
  setIcon(btn.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "plus");
  if (start !== null) btn.createSpan({ text: "Add" });
  form.addEventListener("submit", (e: SubmitEvent) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) {
      input.focus();
      return;
    }
    const day = chip?.value() ?? "";
    if (day !== "" && day !== start && day < todayIso()) {
      new Notice("That day is over. Pick today or later.");
      return;
    }
    // Gone before the redraw that the new line itself causes.
    drafts.delete(draft);
    input.disabled = true;
    btn.disabled = true;
    void add(text, day)
      .then(() => {
        input.value = "";
        drafts.delete(draft);
        chip?.reset();
        // It won't show in this list, so say where it went.
        if (day !== "" && day !== start) new Notice(`“${text}” is on ${formatDate(day)}`);
      })
      .catch((err: unknown) => {
        drafts.set(draft, text);
        new Notice(`Task Hub: ${err instanceof Error ? err.message : String(err)}`);
      })
      .finally(() => {
        input.disabled = false;
        btn.disabled = false;
        input.focus();
      });
  });
  return form;
}
