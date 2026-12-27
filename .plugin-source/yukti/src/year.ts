import { MarkdownRenderChild, setIcon } from "obsidian";
import type YuktiPlugin from "./main";
import { formatEst } from "./parse";
import { firstYear, percentOf, yearLines, type DayMark, type PracticeBook, type YearLine } from "./practice-log";
import { openRoutineEdit } from "./practice";
import { RoutineTimesModal } from "./routine-times";
import { describeSchedule } from "./schedule";
import { button, todayIso, type PaneHost } from "./ui";

export const YEAR_BLOCK = "yukti-year";

const monthShort = new Intl.DateTimeFormat(undefined, { month: "short" });
const monthLong = new Intl.DateTimeFormat(undefined, { month: "long" });
const MARK_WORD: Record<DayMark, string> = { done: "done", missed: "missed", open: "still open" };
/** Hidden on a phone; the opened row says them in words. */
const COLUMNS: readonly { label: string; wide: boolean }[] = [
  { label: "Routine", wide: false }, { label: "Due", wide: true }, { label: "Done", wide: false }, { label: "Missed", wide: false }, { label: "Consistency", wide: false }, { label: "Longest run", wide: true }, { label: "Time", wide: true },
];

interface YearState {
  year: number;
  open: Set<string>;
}

/** Due, done, missed and consistency of every routine in one year. The same table in Yukti and in a note. */
function renderYear(parent: HTMLElement, plugin: YuktiPlugin, state: YearState, redraw: () => void): void {
  const book: PracticeBook = plugin.practice.book;
  const today = todayIso();
  const thisYear = Number(today.slice(0, 4));
  const lines = yearLines(book, state.year, today);
  const go = (by: number) => (): void => {
    state.year += by;
    redraw();
  };

  const box = parent.createEl("section", { cls: "th-box is-done th-year", attr: { "aria-label": `Routines in ${state.year}` } });
  const head = box.createDiv({ cls: "th-year-head" });
  head.createEl("h3", { text: `Routines in ${state.year}`, attr: { "aria-live": "polite" } });
  const back = button(head, "year-prev", { label: "Year before", icon: "chevron-left", iconOnly: true, onClick: go(-1) });
  back.disabled = state.year <= firstYear(book, today);
  const next = button(head, "year-next", { label: "Next year", icon: "chevron-right", iconOnly: true, onClick: go(1) });
  next.disabled = state.year >= thisYear;

  if (lines.length === 0) {
    box.createEl("p", { cls: "th-empty", text: `No routines in ${state.year}. Add one on Today, under Routines, and tick it. This table fills itself.` });
    return;
  }

  const done = lines.reduce((n, l) => n + l.done, 0);
  const missed = lines.reduce((n, l) => n + l.missed, 0);
  const whole = percentOf(done, missed);
  const sum = box.createDiv({ cls: "th-counts th-year-sum" });
  for (const [icon, n, word, cls] of [["list", String(lines.length), lines.length === 1 ? "routine" : "routines", "total"], ["check", String(done), "done", "done"], ["x", String(missed), "missed", "missed"], ["flame", whole === null ? "–" : `${whole}%`, "consistent", "total"]] as const) {
    const one = sum.createSpan({ cls: `th-stat is-${cls}` });
    setIcon(one.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), icon);
    one.createEl("strong", { text: n });
    one.appendText(word);
  }

  const table = box.createEl("table", { cls: "th-year-table" });
  const top = table.createEl("thead").createEl("tr");
  for (const c of COLUMNS) top.createEl("th", { cls: c.wide ? "is-wide" : "", text: c.label, attr: { scope: "col" } });
  const body = table.createEl("tbody");
  lines.forEach((l, i) => renderLine(body, plugin, l, state, redraw, `th-year-${state.year}-${i}`, today));
}

function renderLine(body: HTMLElement, plugin: YuktiPlugin, l: YearLine, state: YearState, redraw: () => void, id: string, today: string): void {
  const open = state.open.has(l.name);
  const known = l.marks.size > 0;
  const row = body.createEl("tr", { cls: "th-year-row" });
  const name = row.createEl("th", { attr: { scope: "row" } }).createEl("button", { cls: "th-row-title", attr: { type: "button", title: l.name, "aria-expanded": String(open), "aria-controls": id, "data-fk": `year-${l.name}` } });
  setIcon(name.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), open ? "chevron-down" : "chevron-right");
  name.createSpan({ cls: "th-row-name", text: l.name });
  name.addEventListener("click", () => {
    if (!state.open.delete(l.name)) state.open.add(l.name);
    redraw();
  });
  row.createEl("td", { cls: "is-wide", text: known ? String(l.done + l.missed) : "–" });
  row.createEl("td", { text: String(known ? l.done : l.days) });
  row.createEl("td", { text: known ? String(l.missed) : "–" });
  const part = row.createEl("td").createDiv({ cls: "th-year-part" });
  part.createSpan({ text: l.percent === null ? "–" : `${l.percent}%` });
  part.createDiv({ cls: "th-progress", attr: { "aria-hidden": "true" } }).createDiv({ cls: "th-progress-fill" }).style.width = `${l.percent ?? 0}%`;
  row.createEl("td", { cls: "is-wide", text: known ? String(l.best) : "–" });
  row.createEl("td", { cls: "is-wide", text: l.minutes > 0 ? formatEst(l.minutes) : "–" });
  if (!open) return;

  const more = body.createEl("tr", { cls: "th-year-more", attr: { id } }).createEl("td", { attr: { colspan: String(COLUMNS.length) } });
  const words = more.createDiv({ cls: "th-row-meta" });
  const waiting = [...l.marks.values()].filter((m) => m === "open").length;
  for (const w of [
    l.schedule?.kind === "any" ? "On no particular day, so it's only counted" : l.schedule ? `Due ${l.schedule.kind === "daily" ? "every day" : describeSchedule(l.schedule).replace(/^a day$/, "every day")}` : "Its line was removed, so missed days can't be counted",
    known ? `${l.done} of ${l.done + l.missed} kept` : "", known ? `Longest run ${l.best}` : "", l.minutes > 0 ? `${formatEst(l.minutes)} in all` : "", waiting > 0 ? "The latest one can still be done" : "",
  ]) if (w) words.createSpan({ text: w });
  if (known) renderMonths(more, l, state.year, today);
  const p = plugin.practice.book.practices.filter((x) => x.name === l.name).pop();
  if (!p) return;
  const foot = more.createDiv({ cls: "th-foot" });
  button(foot, `year-times-${l.name}`, { label: "Times", icon: "list", onClick: () => new RoutineTimesModal(plugin, p).open() }, `Every time of ${l.name}: edit, delete, or add a day you forgot`);
  button(foot, `year-edit-${l.name}`, { label: "Edit routine", icon: "settings-2", onClick: () => openRoutineEdit(plugin, p) }, `Edit ${l.name}: name, days, goal, reason`);
}

/** A line per month: a square for each day, and how the month went. */
function renderMonths(parent: HTMLElement, l: YearLine, year: number, today: string): void {
  const grid = parent.createDiv({ cls: "th-year-months" });
  for (let m = 0; m < 12; m++) {
    const key = `${year}-${String(m + 1).padStart(2, "0")}`;
    if (key > today.slice(0, 7)) break;
    const days = [...l.marks.entries()].filter(([d]) => d.startsWith(key)).sort(([a], [z]) => a.localeCompare(z));
    if (days.length === 0) continue;
    const date = new Date(year, m, 1);
    const kept = days.filter(([, x]) => x === "done").length;
    const lost = days.filter(([, x]) => x === "missed").flatMap(([d]) => (l.loose.has(d) ? [] : [Number(d.slice(8))]));
    const short = days.filter(([, x]) => x === "missed").length;
    grid.createSpan({ cls: "th-year-month", text: monthShort.format(date), attr: { "aria-hidden": "true" } });
    const strip = grid.createDiv({ cls: "th-year-days", attr: { role: "img", "aria-label": `${monthLong.format(date)}: ${kept} done${lost.length > 0 ? `, missed on ${lost.join(", ")}` : short > 0 ? `, ${short} missed` : ""}` } });
    const size = new Date(year, m + 1, 0).getDate();
    for (let d = 1; d <= size; d++) {
      const mark = l.marks.get(`${key}-${String(d).padStart(2, "0")}`);
      strip.createSpan({ cls: mark ? `is-${mark}` : "", attr: mark ? { title: `${d} ${monthShort.format(date)}: ${mark === "missed" && l.loose.has(`${key}-${String(d).padStart(2, "0")}`) ? "one time short" : MARK_WORD[mark]}` } : {} });
    }
    grid.createSpan({ cls: "th-year-count", text: `${kept}/${kept + short}`, attr: { "aria-hidden": "true" } });
  }
}

export class YearPane {
  private readonly state: YearState = { year: Number(todayIso().slice(0, 4)), open: new Set() };

  constructor(private readonly host: PaneHost) {}

  render(root: HTMLElement): void {
    const { host } = this;
    const page = root.createDiv({ cls: "th-page" });
    const foot = page.createDiv({ cls: "th-foot" });
    button(foot, "year-back", { label: "Today", icon: "arrow-left", onClick: () => host.go("today") }, "Back to Today");
    renderYear(page, host.plugin, this.state, () => host.refresh());
  }
}

/** The same table inside a note. A year written in the block shows that year first. */
export class YearBlock extends MarkdownRenderChild {
  private readonly state: YearState;
  private shown = "";

  constructor(el: HTMLElement, private readonly plugin: YuktiPlugin, source: string) {
    super(el);
    this.state = { year: Number(/\b(\d{4})\b/.exec(source)?.[1] ?? todayIso().slice(0, 4)), open: new Set() };
  }

  override onload(): void {
    this.containerEl.addClass("th-root", "th-in-note");
    this.register(this.plugin.index.onChange(() => this.update()));
    this.update();
  }

  /** Any edit in the vault lands here; most don't touch a routine. */
  private update(): void {
    if (this.plugin.index.state.status !== "ready") {
      if (this.shown === "") this.containerEl.setText("Loading…");
      return;
    }
    const next = JSON.stringify([todayIso(), this.plugin.practice.book]);
    if (next === this.shown) return;
    this.shown = next;
    this.draw();
  }

  private draw(): void {
    const { containerEl: el } = this;
    const held = el.ownerDocument.activeElement;
    const key = held && el.contains(held) ? held.getAttribute("data-fk") : null;
    el.empty();
    renderYear(el, this.plugin, this.state, () => this.draw());
    if (key) el.querySelector<HTMLElement>(`[data-fk="${CSS.escape(key)}"]`)?.focus();
  }
}
