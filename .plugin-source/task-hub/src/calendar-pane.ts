import { moment, setIcon } from "obsidian";
import { choices } from "../../shared/time-field";
import { KIND_WORD, addMonths, byDay, dayWords, monthDays, ritualsOn, type DayItem } from "./agenda";
import { diary } from "./diary";
import { addDays, todayTasks } from "./insight";
import type { Project, Task } from "./model";
import { formatEst } from "./parse";
import { moreAction } from "./today";
import { button, foldSection, renderAddBox, renderRow, setStatus, todayIso, type PaneHost } from "./ui";

type AddAs = "do" | "due" | "goal";
const ADD: Record<AddAs, { label: string; placeholder: string }> = {
  do: { label: "To do", placeholder: "Add a task for this day…" },
  due: { label: "Deadline", placeholder: "Add a task with this deadline…" },
  goal: { label: "Goal", placeholder: "What must be true by this day?" },
};
/** Names shown in a day's box on a wide screen. A phone shows dots. */
const NAMES = 3;
const DOTS = 3;

const monthName = new Intl.DateTimeFormat(undefined, { month: "long", year: "numeric" });
const longDay = new Intl.DateTimeFormat(undefined, { weekday: "long", day: "numeric", month: "long" });
const shortWeekday = new Intl.DateTimeFormat(undefined, { weekday: "short" });
const at = (day: string): Date => new Date(`${day}T00:00:00`);

/** A month of tasks, goals and project ends. Pick a day to see it below, and add to it. */
export class CalendarPane {
  private day: string | null = null;
  private as: AddAs = "do";

  constructor(private readonly host: PaneHost) {}

  render(root: HTMLElement, tasks: readonly Task[], projects: readonly Project[]): void {
    const { host } = this;
    const today = todayIso();
    const day = this.day ?? today;
    const days = byDay(tasks, host.plugin.index.goals(), projects);
    // Today also holds what has no date: "Do now", in progress and overdue tasks. The same list as Today's.
    const dated = new Set((days.get(today) ?? []).flatMap((i) => ("task" in i ? [i.task.id] : [])));
    const undated = todayTasks(tasks, today, host.plugin.settings.staleDays).filter((t) => !dated.has(t.id));
    if (undated.length > 0) days.set(today, [...(days.get(today) ?? []), ...undated.map((task): DayItem => ({ kind: "do", task, title: task.title, path: task.path }))]);
    const done = new Map<string, string[]>();
    for (const t of tasks) if (t.status === "done" && t.completedOn) done.set(t.completedOn, [...(done.get(t.completedOn) ?? []), t.title]);
    const page = root.createDiv({ cls: `th-page th-cal-page${host.plugin.settings.calendarSide ? " is-side" : ""}` });
    this.renderMonth(page.createEl("section", { attr: { "aria-label": "Month" } }), days, done, day, today);
    this.renderDay(page, days.get(day) ?? [], tasks, day, today);
  }

  private pick(day: string, focus: boolean): void {
    this.day = day;
    this.host.refresh();
    if (focus) document.querySelector<HTMLElement>(`[data-fk="cal-${day}"]`)?.focus();
  }

  private renderMonth(sec: HTMLElement, days: ReadonlyMap<string, readonly DayItem[]>, done: ReadonlyMap<string, readonly string[]>, day: string, today: string): void {
    const { host } = this;
    const head = sec.createDiv({ cls: "th-cal-head" });
    head.createEl("h3", { text: monthName.format(at(day)), attr: { "aria-live": "polite" } });
    if (day !== today) button(head, "cal-today", { label: "Today", onClick: () => this.pick(today, false) }, "Go to today");
    button(head, "cal-prev", { label: "Month before", icon: "chevron-left", iconOnly: true, onClick: () => this.pick(addMonths(day, -1), false) });
    button(head, "cal-next", { label: "Next month", icon: "chevron-right", iconOnly: true, onClick: () => this.pick(addMonths(day, 1), false) });

    const side = host.plugin.settings.calendarSide;
    const swap = button(head, "cal-layout", { label: side ? "Put the day below the month" : "Put the day beside the month", icon: side ? "panel-bottom" : "panel-right", iconOnly: true, onClick: () => {
      host.plugin.settings = { ...host.plugin.settings, calendarSide: !side };
      void host.plugin.saveStats();
      host.refresh();
    } });
    swap.addClass("th-cal-layout");

    const all = monthDays(day, moment.localeData().firstDayOfWeek());
    const grid = sec.createDiv({ cls: "th-cal", attr: { role: "group", "aria-label": `${monthName.format(at(day))}. Arrow keys move between days` } });
    for (const d of all.slice(0, 7)) grid.createDiv({ cls: "th-cal-week", text: shortWeekday.format(at(d)), attr: { "aria-hidden": "true" } });
    for (const d of all) {
      const items = days.get(d) ?? [];
      const finished = done.get(d) ?? [];
      const names: { kind: DayItem["kind"] | "done"; title: string }[] = [...items, ...finished.map((title) => ({ kind: "done" as const, title }))];
      const b = grid.createEl("button", {
        cls: `th-cal-day${d.slice(0, 7) === day.slice(0, 7) ? "" : " is-other"}${d === today ? " is-today" : ""}`,
        attr: {
          type: "button", "data-fk": `cal-${d}`, tabindex: d === day ? "0" : "-1", "aria-pressed": String(d === day),
          "aria-label": `${longDay.format(at(d))}${d === today ? ", today" : ""}${items.length > 0 ? `. ${dayWords(items)}` : ""}${finished.length > 0 ? `. ${finished.length} finished` : ""}`,
          ...(d === today ? { "aria-current": "date" } : {}),
        },
      });
      b.createSpan({ cls: "th-cal-num", text: String(Number(d.slice(8))) });
      if (names.length > 0) {
        const list = b.createSpan({ cls: "th-cal-names" });
        // One more name costs the same line as "1 more".
        const room = names.length === NAMES + 1 ? names.length : NAMES;
        for (const i of names.slice(0, room)) list.createSpan({ cls: `th-cal-name is-${i.kind}`, text: i.title });
        if (names.length > room) list.createSpan({ cls: "th-cal-more", text: `${names.length - room} more` });
        const dots = b.createSpan({ cls: "th-cal-dots" });
        for (const i of names.slice(0, DOTS)) dots.createSpan({ cls: `is-${i.kind}` });
      }
      b.addEventListener("click", () => this.pick(d, true));
    }
    grid.addEventListener("keydown", (e: KeyboardEvent) => {
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key];
      const to = step !== undefined ? addDays(day, step) : e.key === "PageUp" ? addMonths(day, -1) : e.key === "PageDown" ? addMonths(day, 1) : null;
      if (to === null) return;
      e.preventDefault();
      this.pick(to, true);
    });

    const key = sec.createDiv({ cls: "th-cal-key" });
    for (const k of ["do", "due", "goal"] as const) {
      const one = key.createSpan();
      one.createSpan({ cls: `th-cal-keydot is-${k}`, attr: { "aria-hidden": "true" } });
      one.appendText(KIND_WORD[k]);
    }
    const last = key.createSpan();
    last.createSpan({ cls: "th-cal-keydot is-done", attr: { "aria-hidden": "true" } });
    last.appendText("Finished");
  }

  private renderDay(page: HTMLElement, items: readonly DayItem[], all: readonly Task[], day: string, today: string): void {
    const { host } = this;
    const rituals = ritualsOn(host.plugin.practice.book, day, today);
    const did = diary(day, host.plugin.focusLog.sessions, host.plugin.practice.book, all);
    const count = [[items.length, "to do"], [rituals.length, rituals.length === 1 ? "routine" : "routines"], [did.rows.length, "done"]].filter(([n]) => n !== 0).map(([n, word]) => `${n} ${word}`).join(" · ");
    const sec = foldSection(page, host, { key: "cal-day", tone: day === today ? "now" : day < today ? "done" : "doing", title: `${longDay.format(at(day))}${day === today ? ", today" : ""}`, count: count || "nothing yet" });
    if (day >= today) this.renderAdd(sec, day);
    for (const i of items) {
      if (i.kind !== "goal" && i.kind !== "project") continue;
      const b = sec.createEl("button", { cls: "th-cal-goal", attr: { type: "button", title: `Open ${i.title}`, "data-fk": `cal-open-${i.path}` } });
      setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), i.kind === "goal" ? "target" : "folder-kanban");
      b.createSpan({ cls: "th-cal-kind", text: KIND_WORD[i.kind] });
      b.createSpan({ text: i.title });
      b.addEventListener("click", () => void host.plugin.openPath(i.path, -1, false));
    }
    const tasks = items.flatMap((i) => ("task" in i ? [i.task] : []));
    if (tasks.length > 0) {
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of tasks) renderRow(ul, host, t, today, [...(day > today ? [{ key: "do", label: "Do today", icon: "sun", iconOnly: true, onClick: () => setStatus(host, t, "now", "Added to today") }] : []), moreAction(host, t)]);
    } else if (items.length === 0 && rituals.length === 0 && did.rows.length === 0) sec.createEl("p", { cls: "th-empty", text: day < today ? "Nothing on this day." : "Nothing on this day yet." });
    if (rituals.length > 0) {
      sec.createEl("h4", { text: day < today ? "Routines missed" : "Routines" });
      const ul = sec.createEl("ul", { cls: "th-cal-list" });
      for (const p of rituals) {
        const li = ul.createEl("li");
        setIcon(li.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), day < today ? "x" : "circle");
        li.createSpan({ cls: "th-cal-what", text: p.name });
        li.createSpan({ cls: "th-cal-time", text: formatEst(p.minutes) });
      }
    }
    if (did.rows.length > 0) {
      sec.createEl("h4", { text: did.minutes > 0 ? `Done · ${formatEst(did.minutes)}` : "Done" });
      const ul = sec.createEl("ul", { cls: "th-cal-list" });
      did.rows.forEach((r, i) => {
        const li = ul.createEl("li", { cls: r.done || r.ritual ? "is-done" : "" });
        const word = r.done ? "Finished" : r.ritual ? "Routine done" : "Worked on";
        setIcon(li.createSpan({ cls: "th-icon", attr: { role: "img", "aria-label": word, title: word } }), r.done || r.ritual ? "check" : "timer");
        const { note } = r;
        if (note === null) li.createSpan({ cls: "th-cal-what", text: r.name });
        else {
          const b = li.createEl("button", { cls: "th-link th-cal-what", text: r.name, attr: { type: "button", title: `Open ${note.split("/").pop() ?? note}`, "data-fk": `cal-done-${i}` } });
          b.addEventListener("click", () => void host.plugin.openPath(`${note}.md`, -1, false));
        }
        const time = [r.when, r.minutes === null ? null : formatEst(r.minutes)].filter((x) => x !== null).join(" · ");
        if (time) li.createSpan({ cls: "th-cal-time", text: time });
      });
    }
  }

  private renderAdd(sec: HTMLElement, day: string): void {
    const { host } = this;
    const add = sec.createDiv({ cls: "th-cal-add vk-form" });
    const box = createDiv({ cls: "th-cal-addbox" });
    const draw = (): void => {
      box.empty();
      renderAddBox(box, "add-cal", ADD[this.as].placeholder, `${ADD[this.as].label}: ${longDay.format(at(day))}`, (text, on) => host.plugin.addOnDay(text, on, this.as), day);
    };
    choices(add, {
      label: "Add to this day",
      options: (["do", "due", "goal"] as const).map((k) => ({ value: k, label: ADD[k].label })),
      value: this.as,
      onChange: (v) => {
        this.as = v;
        draw();
      },
    });
    add.appendChild(box);
    draw();
  }
}
