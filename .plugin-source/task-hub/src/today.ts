import { setIcon } from "obsidian";
import { clockOf, onDay } from "../../shared/clock";
import { FOCUS_ICON } from "./focus";
import { FIX_FOR, addDays, dayOf, fits, load, notToday, pace, pattern, suggestions, timeLeft, todayTasks, type Fit, type Pace } from "./insight";
import { focusedMinutes } from "./practice-log";
import { assertNever, type Task, type Undo } from "./model";
import { formatEst } from "./parse";
import { practiceMinutesLeft, renderPractice } from "./practice";
import { openMoveMenu, taskEntries, type MenuEntry } from "./move-menu";
import { timeSelect } from "./time-select";
import { dayCount, fact, foldSection, button, renderAddBox, renderRow, setStatus, todayIso, type PaneHost, type RowAction, type LineRow } from "./ui";

/** Your free time for tasks, in place: change it when the day turns out differently. */
function freeTime(parent: HTMLElement, host: PaneHost, when: string): void {
  const wrap = parent.createDiv({ cls: "th-timed" });
  fact(wrap, "hourglass", "", `Your free time ${when}`);
  timeSelect(wrap, {
    app: host.plugin.app, fk: "free-time", question: `How much free time do you have ${when}?`, placeholder: "Free time", minutes: host.plugin.settings.dailyMinutes, max: 960,
    onSet: (m) => {
      host.plugin.settings = { ...host.plugin.settings, dailyMinutes: Math.max(15, m) };
      // Tasks given in days are measured in this, so the list is read again.
      void host.plugin.saveSettings();
      host.refresh();
    },
  });
}

/** "About 3h of work" against the free time: your estimates, corrected by your own pace. */
export function renderLoad(parent: HTMLElement, host: PaneHost, tasks: readonly Task[], p: Pace, when: string): void {
  const free = host.plugin.settings.dailyMinutes;
  const l = load(tasks, p, free);
  const over = l.likely - free;
  const box = parent.createDiv({ cls: `th-load${over > 0 ? " is-over" : ""}` });
  const line = box.createDiv({ cls: "th-load-line" });
  line.createSpan({ cls: "th-load-main", text: l.likely === 0 ? "No time planned yet" : `About ${formatEst(l.likely)} of work` });
  freeTime(line, host, when);

  const bar = box.createDiv({ cls: "th-load-bar", attr: { role: "img", "aria-label": `${formatEst(l.likely)} likely, ${formatEst(free)} free` } });
  // Past the free time, the bar shows what fits and what doesn't.
  const fits = over > 0 ? (free / l.likely) * 100 : (l.likely / free) * 100;
  bar.createDiv({ cls: "th-load-fill" }).style.width = `${Math.round(fits)}%`;
  if (over > 0) bar.createDiv({ cls: "th-load-over" });

  if (over > 0) box.createEl("p", { cls: "th-load-note", text: `${formatEst(over)} too much. Move one out or cut it smaller.` });
  const notes: string[] = [];
  if (l.unestimated > 0) notes.push(`${l.unestimated} ${l.unestimated === 1 ? "task has" : "tasks have"} no time set.`);
  if (l.planned > 0) notes.push(p.measured ? `Your tasks really take ${p.ratio.toFixed(1)}× what you plan, so that's counted.` : `Plans usually run over, so ${p.ratio}× is counted until your own pace is known.`);
  if (notes.length > 0) box.createEl("p", { cls: "th-hint", text: notes.join(" ") });
}

const FIT_ICON: Record<Fit["kind"], string> = { fits: "check", part: "circle-dot", no: "x", over: "alert-triangle", unset: "help-circle" };

/** The same in a word or two, for the line. */
function fitShort(f: Fit): string {
  switch (f.kind) {
    case "fits": return `by ${clockOf(Date.now() + f.doneIn * 60_000)}`;
    case "part": return `${formatEst(f.room)} of ${formatEst(f.need)}`;
    case "no": return "won't fit";
    case "over": return f.by > 0 ? `+${formatEst(f.by)}` : "";
    case "unset": return "no time";
    default: return assertNever(f);
  }
}

function fitText(f: Fit): string {
  switch (f.kind) {
    case "fits": return `Fits, done by about ${clockOf(Date.now() + f.doneIn * 60_000)}`;
    case "part": return `Only ${formatEst(f.room)} of ${formatEst(f.need)} fits today`;
    case "no": return `Won't fit today, needs ${formatEst(f.need)}`;
    case "over": return f.by > 0 ? `${formatEst(f.by)} over its time. Set a new time` : "Its time is used up. Set a new time";
    case "unset": return "Set a time to see if it fits";
    default: return assertNever(f);
  }
}

export class TodayPane {
  private showRest = false;
  private showDone = false;
  private lastPart: number | null = null;
  /** Draws the parts that change with the clock. Set while Today is on screen. */
  private live: (() => void) | null = null;

  /** Only the numbers are drawn again, so a half-typed task is never lost. */
  tick(): void {
    this.live?.();
  }

  constructor(private readonly host: PaneHost) {}

  render(root: HTMLElement, all: readonly Task[]): void {
    const { host } = this;
    const { settings: s } = host.plugin;
    const today = todayIso();
    const chosen = todayTasks(all, today, s.staleDays);
    const shown = chosen.slice(0, s.wipLimit);
    const rest = chosen.slice(s.wipLimit);
    const p = pace(all);

    const page = root.createDiv({ cls: "th-page" });
    this.renderLesson(page, today);

    const day = dayCount(all, today, s.staleDays);
    const total = day.done + day.left;
    const sec = foldSection(page, host, { key: "today", tone: "now", title: "Today", count: total > 0 ? `${day.done} of ${total} done` : "" });
    const sum = sec.createDiv({ cls: "th-sum" });
    const work = sum.createDiv({ cls: "th-load" });
    const counts = work.createDiv({ cls: "th-counts" });
    for (const [icon, n, word] of [["list", total, "total"], ["check", day.done, "done"], ["circle", day.left, "left"]] as const) {
      const one = counts.createSpan({ cls: `th-stat is-${word}` });
      setIcon(one.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
      one.createEl("strong", { text: String(n) });
      one.appendText(word);
    }
    const doneBar = work.createDiv({ cls: "th-load-bar is-done", attr: { role: "img", "aria-label": `${day.done} of ${total} tasks done today` } }).createDiv({ cls: "th-load-fill" });
    const part = total === 0 ? 0 : Math.round((day.done / total) * 100);
    // It starts where it was, so finishing something can be seen moving it.
    doneBar.style.width = `${this.lastPart ?? part}%`;
    this.lastPart = part;
    window.requestAnimationFrame(() => window.requestAnimationFrame(() => (doneBar.style.width = `${part}%`)));
    const top = sum.createDiv({ cls: "th-load" });
    const line = top.createDiv({ cls: "th-load-line" });
    const main = line.createSpan({ cls: "th-load-main" });
    freeTime(line, host, "today");
    const bar = top.createDiv({ cls: "th-load-bar", attr: { role: "img" } });
    const fill = bar.createDiv({ cls: "th-load-fill" });

    renderAddBox(sec, "add-today", "Add a task…", "Add a task", (text, day) => host.plugin.addForDay(text, day), today);
    const labels: Pick<LineRow, "facts" | "meta">[] = [];
    if (shown.length === 0) sec.createEl("p", { cls: "th-empty", text: "Nothing chosen yet. Pick one task below, or write one above." });
    else {
      const ul = sec.createEl("ul", { cls: "th-rows" });
      shown.forEach((t, i) => labels.push(this.renderTodayRow(ul, t, today, i === 0)));
    }
    this.live = () => {
      if (!main.isConnected) {
        this.live = null;
        return;
      }
      const now = Date.now();
      const run = host.plugin.focus.run;
      const running = run && run.pausedAt === null ? Math.max(0, Math.round((now - run.startedAt) / 60_000)) : 0;
      const spent = focusedMinutes(host.plugin.practice.book, host.plugin.dayLog.entries, today, today) + running;
      const left = timeLeft(s.dailyMinutes, spent, Math.round((onDay(now, s.dayEnd) - now) / 60_000));
      const over = spent - s.dailyMinutes;
      main.setText([spent > 0 ? `${formatEst(spent)} done` : "", over > 0 ? `${formatEst(over)} over` : left === 0 ? `day ended ${s.dayEnd}` : `${formatEst(left)} left`].filter((x) => x !== "").join(" · "));
      top.toggleClass("is-over", over > 0);
      fill.style.width = `${Math.min(100, Math.round((spent / s.dailyMinutes) * 100))}%`;
      bar.setAttr("aria-label", `${formatEst(spent)} of ${formatEst(s.dailyMinutes)} used`);
      const onNow = running > 0 ? host.plugin.focusedTask()?.id : undefined;
      // Routines still to come take their time first: they were promised first.
      const room = Math.max(0, left - practiceMinutesLeft(host.plugin.practice.book, today));
      fits(shown.map((t) => (t.id === onNow ? { ...t, spentMinutes: (t.spentMinutes ?? 0) + running } : t)), p, room, s.dailyMinutes).forEach((f, i) => {
        const at = labels[i];
        const words = fitText(f);
        if (!at || at.facts.dataset["fit"] === words) return;
        at.facts.dataset["fit"] = words;
        for (const box of [at.facts, at.meta]) box.querySelectorAll(".th-fit").forEach((x) => x.remove());
        fact(at.facts, FIT_ICON[f.kind], fitShort(f), words, `th-fit is-${f.kind}`);
        // Without a time, the field beside it already asks for one.
        if (f.kind !== "unset") at.meta.createSpan({ cls: "th-fit", text: words });
        if (f.kind !== "unset" && f.kind !== "over") at.meta.createSpan({ cls: "th-fit", text: p.measured ? `Counted at ${p.ratio.toFixed(1)}×, your real pace` : `Counted at ${p.ratio}×, because plans run over` });
      });
    };
    this.live();
    this.renderRest(sec, rest, all.filter((t) => t.status === "done" && t.completedOn === today), today);

    const tomorrow = addDays(today, 1);
    if (shown.length < s.wipLimit) this.renderNext(page, suggestions(all, today, s.staleDays, 10).filter((t) => dayOf(t) !== tomorrow).slice(0, 5), today);

    this.renderTomorrow(page, all.filter((t) => t.status === "open" && dayOf(t) === tomorrow), today, tomorrow);

    renderPractice(page, host);
  }

  /** Last night's correction, and the mistake that keeps repeating, shown when it can still change today. */
  private renderLesson(page: HTMLElement, today: string): void {
    const entries = this.host.plugin.dayLog.entries;
    const last = [...entries].reverse().find((e) => e.date < today && e.correction !== "");
    const pat = pattern(entries, today, 14);
    if (!last && pat.topCount < 2) return;
    const box = page.createDiv({ cls: "th-lesson" });
    setIcon(box.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "lightbulb");
    const text = box.createDiv();
    if (last) text.createEl("p", { cls: "th-lesson-main", text: last.correction });
    if (pat.topReason && pat.topCount >= 2) {
      text.createEl("p", { cls: "th-hint", text: `“${pat.topReason}” stopped you ${pat.topCount} times in 14 days. ${FIX_FOR[pat.topReason]}` });
    }
  }

  /** Returns the line that says whether it fits. */
  private renderTodayRow(ul: HTMLElement, t: Task, today: string, first = false): LineRow {
    const { host } = this;
    const running = host.plugin.focusedTask()?.id === t.id;
    const row = renderRow(ul, host, t, today, [
      running
        ? { key: "stop", label: "Stop focus", icon: "square", onClick: () => host.plugin.openStop() }
        : { key: "focus", label: "Focus", icon: FOCUS_ICON, primary: first && !host.plugin.focus.run, onClick: () => host.plugin.focusOn(t) },
      moreAction(host, t, [[{ title: "Not today", icon: "corner-up-left", run: () => void host.act(`Not today: ${t.title}`, () => host.plugin.apply(t, notToday(t, today))) }]]),
    ]);
    if (first) row.row.addClass("is-first");
    return row;
  }

  /** Two lists that open under Today: the ones that wait, and what you already finished. */
  private renderRest(sec: HTMLElement, rest: readonly Task[], done: readonly Task[], today: string): void {
    if (rest.length + done.length === 0) return;
    const { host } = this;
    const box = sec.createDiv({ cls: "th-rest" });
    const toggle = (fk: string, label: string, open: boolean, flip: () => void): void => {
      const b = button(box, fk, { label, icon: open ? "chevron-down" : "chevron-right", onClick: () => {
        flip();
        host.refresh();
      } });
      b.setAttr("aria-expanded", String(open));
    };
    if (rest.length > 0) toggle("rest-toggle", `${rest.length} more started or due`, this.showRest, () => (this.showRest = !this.showRest));
    if (done.length > 0) toggle("done-toggle", `${done.length} done today`, this.showDone, () => (this.showDone = !this.showDone));
    if (rest.length > 0 && this.showRest) {
      button(box, "rest-clear", { label: "Put them all back", icon: "corner-up-left", onClick: () => void host.act(`Put back ${rest.length} tasks`, () => applyAll(host, rest, (t) => notToday(t, today))) });
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of rest) this.renderTodayRow(ul, t, today);
    }
    if (done.length > 0 && this.showDone) {
      const ul = sec.createEl("ul", { cls: "th-rows", attr: { "aria-label": "Done today" } });
      for (const t of done) renderRow(ul, host, t, today, [moreAction(host, t)]);
    }
  }

  private renderTomorrow(page: HTMLElement, tasks: readonly Task[], today: string, tomorrow: string): void {
    const { host } = this;
    const sec = foldSection(page, host, { key: "tomorrow", tone: "doing", title: "Tomorrow", count: tasks.length > 0 ? String(tasks.length) : "nothing yet" });
    const add = renderAddBox(sec, "add-tomorrow", "Add a task…", "Add a task", (text, day) => host.plugin.addForDay(text, day), tomorrow);
    button(add, "go-plan", { label: "Plan tomorrow", icon: "moon", onClick: () => host.go("plan") });
    if (tasks.length > 0) {
      const ul = sec.createEl("ul", { cls: "th-rows" });
      for (const t of tasks) renderRow(ul, host, t, today, [{ key: "do", label: "Do today", icon: "sun", onClick: () => setStatus(host, t, "now", "Added to today") }, moreAction(host, t)]);
    }
  }

  private renderNext(page: HTMLElement, picks: readonly Task[], today: string): void {
    if (picks.length === 0) return;
    const { host } = this;
    const sec = foldSection(page, host, { key: "next", tone: "open", title: "Pick next", count: String(picks.length) });
    const ul = sec.createEl("ul", { cls: "th-rows" });
    for (const t of picks) renderRow(ul, host, t, today, [{ key: "do", label: "Do today", icon: "sun", onClick: () => setStatus(host, t, "now", "Added to today") }, moreAction(host, t)]);
  }
}

/** The rare choices, behind one icon. */
export const moreAction = (host: PaneHost, t: Task, before: readonly (readonly MenuEntry[])[] = []): RowAction => ({
  key: "move", label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openMoveMenu(host, t, at, [...before, ...taskEntries(host, t)]),
});

/** Applies a change to several tasks, one after another, with one Undo for all of them. */
export async function applyAll(host: PaneHost, tasks: readonly Task[], patch: (t: Task) => Parameters<PaneHost["plugin"]["apply"]>[1]): Promise<Undo | null> {
  const undos: Undo[] = [];
  for (const t of tasks) {
    const u = await host.plugin.apply(t, patch(t));
    if (u) undos.push(u);
  }
  if (undos.length === 0) return null;
  return async () => {
    for (const u of undos.reverse()) await u();
  };
}
