import { Modal, TFile, normalizePath, type App } from "obsidian";
import { cheer, tickPlace } from "./celebrate";
import { shortDate } from "./diary";
import { addDays, daysBetween } from "./insight";
import { cleanFieldText, type Undo } from "./model";
import { formatEst } from "./parse";
import {
  FOREVER, activePractices, addPractice, discipline, doneFor, ended, focusedMinutes, isDue, isRitual, lastDue, nextDue, parseBook, practiceName, replacePractice, setSession, tally, runNow, turns, yearLines, type Practice, type PracticeBook,
} from "./practice-log";
import { LAST_DAY, WEEKDAYS, describeSchedule, type Schedule } from "./schedule";
import { RitualNoteModal } from "./ritual-note";
import type { TaskHubSettings } from "./settings";
import { openEntries } from "./move-menu";
import { timeSelect } from "./time-select";
import { button, fact, foldSection, lineRow, todayIso, type PaneHost } from "./ui";

/** Reads and rewrites the one practice note. */
export class PracticeStore {
  book: PracticeBook = { practices: [], sessions: [] };

  constructor(private readonly app: App, private readonly settings: () => TaskHubSettings) {}

  path(): string {
    const p = normalizePath(this.settings().practiceFile);
    return p.endsWith(".md") ? p : `${p}.md`;
  }

  async reload(): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(this.path());
    this.book = file instanceof TFile ? parseBook(await this.app.vault.cachedRead(file)) : { practices: [], sessions: [] };
  }

  async edit(fn: (text: string) => string): Promise<void> {
    const path = this.path();
    let file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) {
      const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/")) : "";
      if (folder && !this.app.vault.getAbstractFileByPath(folder)) await this.app.vault.createFolder(folder);
      file = await this.app.vault.create(path, "# Practice\n\n## Practising\n\n## Log\n");
    }
    if (!(file instanceof TFile)) throw new Error("The practice note could not be created.");
    this.book = parseBook(await this.app.vault.process(file, fn));
  }
}

/** Minutes of practice still to do today, so the day's plan counts them. */
export function practiceMinutesLeft(book: PracticeBook, today: string): number {
  return activePractices(book, today).reduce((n, p) => n + (isDue(book, p, today) ? p.minutes : 0), 0);
}

export function renderPractice(page: HTMLElement, host: PaneHost): void {
  const store = host.plugin.practice;
  const today = todayIso();
  const active = activePractices(store.book, today);
  // Weekly and monthly ones show from their day until done, and stay for the rest of that day.
  const shown = active.filter((p) => p.schedule.kind === "daily" || isDue(store.book, p, today) || tally(store.book, p, today).today !== null || host.plugin.focus.run?.practice === p.name);
  const did = shown.filter((p) => tally(store.book, p, today).today !== null).length;
  const sec = foldSection(page, host, { key: "rituals", title: "Routines", tone: "done", count: shown.length > 0 ? `${did} of ${shown.length} done` : "" });
  if (active.length === 0) sec.createEl("p", { cls: "th-empty", text: "Nothing here yet. Add one routine, daily, weekly or monthly, or one skill to practise for 30 days." });
  else {
    const resting = active.filter((p) => !shown.includes(p));
    const ul = sec.createEl("ul", { cls: "th-rows" });
    for (const p of shown) renderOne(ul, host, p, today);
    if (resting.length > 0) {
      const line = sec.createDiv({ cls: "th-rest" });
      line.createSpan({ cls: "th-hint", text: "Later:" });
      for (const p of resting) button(line, `prac-early-${p.name}`, { label: `${p.name}, ${turnName(p, nextDue(p, today), today)}`, onClick: () => host.plugin.focusOnPractice(p) }, `${p.name}: next on ${turnName(p, nextDue(p, today), today)}. Start the timer now anyway`);
    }
  }
  const daily = active.filter((p) => p.schedule.kind === "daily").length;
  if (daily > 2) sec.createEl("p", { cls: "th-hint", text: `${daily} a day is a lot. One or two get done; five get dropped.` });
  const foot = sec.createDiv({ cls: "th-foot" });
  button(foot, "practice-new", { label: "Add routine", icon: "plus", soft: true, onClick: () => new NewPracticeModal(host.plugin.app, today, store.book.practices.map((p) => p.name), async (p) => {
    await store.edit((t) => addPractice(t, p));
    await host.plugin.ritualNotes.ready(p);
    host.plugin.record.routineSummaries();
    host.refresh();
  }).open() }, "Add a routine or practice");
  if (store.book.practices.length > 0) button(foot, "practice-year", { label: "Year", icon: "calendar", onClick: () => host.go("year") }, "Year: days done, missed and consistency of every routine");
  if (store.book.practices.length > 0) button(foot, "practice-open", { label: "Practice note", icon: "file-text", onClick: () => void host.plugin.openPath(store.path(), -1, false) }, "Open the Practice note: every routine and its record live there");
  const { entries } = host.plugin.dayLog;
  const total = focusedMinutes(store.book, entries, today, today);
  const week = focusedMinutes(store.book, entries, addDays(today, -6), today);
  if (week > 0) fact(foot, "timer", `${formatEst(total)} today · ${formatEst(week)} in 7 days`, `Focused ${formatEst(total)} today and ${formatEst(week)} in 7 days, tasks and routines together`);
  const now = discipline(store.book, entries, addDays(today, -1), 14);
  if (now.percent !== null) {
    const before = discipline(store.book, entries, addDays(today, -15), 14).percent;
    const trend = before === null || before === now.percent ? "" : now.percent > before ? `, up from ${before}%` : `, down from ${before}%`;
    fact(foot, "flame", `${now.percent}% kept`, `Discipline ${now.percent}%: ${now.kept} of ${now.promised} promises kept in 14 days${trend}`);
  }
}

/** A turn's day: "Sunday" for weekly ones, "1 Jan" for monthly ones. */
const turnName = (p: Practice, day: string, today: string): string =>
  p.schedule.kind === "week" ? (WEEKDAYS[new Date(`${day}T00:00:00`).getDay()] ?? day) : shortDate(day, today.slice(0, 4));

/** Squares shown: two weeks of days, or enough turns to see a habit. */
const STRIP: Record<Schedule["kind"], number> = { daily: 14, week: 8, month: 12 };

function renderOne(ul: HTMLElement, host: PaneHost, p: Practice, today: string): void {
  const store = host.plugin.practice;
  const t = tally(store.book, p, today);
  /** Undo puts this day's session back as it was, and touches nothing else in the note. */
  const log = (minutes: number): void => {
    const at = tickPlace(ul, p.name);
    const before = t.today?.minutes ?? 0;
    const doc = ul.ownerDocument;
    void host.act(minutes === 0 ? `Not done today: ${p.name}` : `${p.name}: ${formatEst(minutes)} today`, async (): Promise<Undo> => {
      await store.edit((text) => setSession(text, { date: today, name: p.name, minutes }));
      if (minutes > 0) await host.plugin.ritualNotes.ready(p);
      host.plugin.record.ticked(p.name, minutes);
      host.plugin.record.routineSummaries();
      if (minutes > 0) await host.plugin.ritualNotes.relink(p.name, today);
      return async () => {
        await store.edit((text) => setSession(text, { date: today, name: p.name, minutes: before }));
        host.plugin.record.ticked(p.name, before);
      };
    }, minutes > 0 && before === 0).then((ok) => {
      if (!ok || minutes === 0 || before > 0 || !host.plugin.settings.celebrate) return;
      const run = runNow(store.book, p, today);
      const due = activePractices(store.book, today).filter((x) => isDue(store.book, x, today)).length;
      const week = [7, 21, 30, 50, 100, 200, 365].includes(run);
      cheer(doc, at, {
        head: run > 1 ? `${run} ${p.schedule.kind === "daily" ? "days" : "times"} in a row!` : "Routine done",
        what: p.name, note: due === 0 ? "All routines for today are done" : `${due} more ${due === 1 ? "routine" : "routines"} today`, from: 0, to: 1, big: week || due === 0,
      });
    });
  };
  const left = daysBetween(today, p.to) + 1;
  const timing = host.plugin.focus.run?.practice === p.name;
  const { row, facts, side, meta, more } = lineRow(ul, `prac-${p.name}`, p.name, (line) => {
    const check = line.createEl("input", { type: "checkbox", cls: "th-check", attr: { "aria-label": `Practised ${p.name} today`, "data-fk": `prac-${p.name}` } });
    check.checked = t.today !== null;
    check.addEventListener("change", () => log(check.checked ? p.minutes : 0));
  });
  row.toggleClass("is-done", t.today !== null);

  const due = lastDue(p, today);
  const often = p.schedule.kind === "daily" ? "a day" : describeSchedule(p.schedule);
  const goal = `Goal ${formatEst(p.minutes)} ${often}`;
  const week = new Set(store.book.sessions.filter((s) => s.name === p.name && s.date > addDays(today, -7) && s.date <= today).map((s) => s.date)).size;
  const [short, count] = !isRitual(p)
    ? [`${t.days}/${p.goal}`, `${t.days} of ${p.goal} ${p.schedule.kind === "daily" ? "days" : "times"}`]
    : p.schedule.kind === "daily" ? [`${week}/7`, `${week} of the last 7 days`] : [`${t.days}×`, `Done ${t.days} ${t.days === 1 ? "time" : "times"}`];
  const late = t.today ? "" : due !== null && due < today ? `Due since ${turnName(p, due, today)}. Doing it late still counts` : t.missedYesterday ? "Missed yesterday, so 5 minutes today counts" : "";
  if (late) fact(facts, "alert-triangle", "", late, "th-late");
  fact(facts, "check", short, count);
  fact(facts, "clock", formatEst(p.minutes), goal);

  const year = yearLines({ practices: store.book.practices.filter((x) => x.name === p.name), sessions: store.book.sessions.filter((x) => x.name === p.name) }, Number(today.slice(0, 4)), today)[0];
  if (p.why) more.prepend(createDiv({ cls: "th-row-why", text: p.why }));
  if (late) meta.createSpan({ cls: "th-late", text: late });
  for (const words of [count, goal, t.minutes > 0 ? `${formatEst(t.minutes)} in total` : "", isRitual(p) ? "" : left === 1 ? "Last day" : `${left} days left`, year && year.percent !== null ? `${today.slice(0, 4)}: ${year.done} done, ${year.missed} missed, ${year.percent}%` : ""]) if (words) meta.createSpan({ text: words });

  // Its last turns as they really went: filled = done, hollow = missed.
  const strip: string[] = [];
  for (let d = due; d !== null && strip.length < STRIP[p.schedule.kind]; d = lastDue(p, addDays(d, -1))) strip.unshift(d);
  if (strip.length > 0) {
    const did = new Set(strip.filter((d) => doneFor(store.book, p, d)));
    const dots = meta.createDiv({ cls: "th-days", attr: { role: "img", "aria-label": `Done ${did.size} of the last ${strip.length} ${p.schedule.kind === "daily" ? "days" : "times"}` } });
    for (const d of strip) dots.createSpan({ cls: `th-day${did.has(d) ? " is-on" : ""}${d === due ? " is-today" : ""}` });
  }

  // Picking a time means "I did this much today", so before that it asks instead of showing a number.
  const done = meta.createDiv({ cls: "th-timed" });
  if (t.today) done.createSpan({ text: "Done today", attr: { "aria-hidden": "true" } });
  timeSelect(done, { app: host.plugin.app, fk: `prac-min-${p.name}`, question: `How long did you do ${p.name} today?`, placeholder: "Log time", minutes: t.today?.minutes ?? null, max: 1439, onSet: log });
  button(side, `prac-note-${p.name}`, { label: "Write a note", icon: "pencil", iconOnly: true, onClick: () => new RitualNoteModal(host.plugin, p, today).open() }, `Write a note about ${p.name}`).title = "Write a note. It's kept in this routine's own note";
  if (timing) button(side, `prac-time-${p.name}`, { label: "Stop timer", icon: "square", primary: true, onClick: () => host.plugin.openStop() });
  else button(side, `prac-time-${p.name}`, { label: "Start", icon: "play", onClick: () => host.plugin.focusOnPractice(p) }, `Start the timer for ${p.name}`);
  button(side, `prac-stop-${p.name}`, { label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openEntries(at, [
    { title: "Write a note…", icon: "pencil", run: () => new RitualNoteModal(host.plugin, p, today).open() },
    { title: "Open its note", icon: "file-text", run: () => void host.plugin.ritualNotes.open(p) },
    ...(p.to > today ? [{ title: isRitual(p) ? "End this routine" : "End this practice", icon: "archive", run: () => {
    void host.act(`Ended: ${p.name}`, async (): Promise<Undo> => {
      const stopped = ended(p, today, t.today !== null);
      await store.edit((text) => replacePractice(text, p, stopped));
      return () => store.edit((text) => replacePractice(text, stopped, p));
    });
  } }] : [])]) }, `More for ${p.name}`);
}

class NewPracticeModal extends Modal {
  constructor(app: App, private readonly today: string, private readonly known: readonly string[], private readonly onSubmit: (p: Practice) => Promise<void>) {
    super(app);
  }

  override onOpen(): void {
    this.titleEl.setText("Add a routine or practice");
    const form = this.contentEl.createEl("form", { cls: "th-quick" });
    let box = form.createDiv({ cls: "vk-box" });
    const wrap = (label: string): HTMLElement => {
      const l = box.createEl("label", { cls: "th-quick-field" });
      l.createSpan({ text: label });
      return l;
    };
    const name = wrap("What will you do?").createEl("input", { type: "text", attr: { placeholder: "e.g. Morning exercise, Weekly finance check…", autocomplete: "off", list: "th-known", "aria-describedby": "th-prac-err" } });
    const why = wrap("Why does this matter to me?").createEl("input", { type: "text", attr: { placeholder: "e.g. I want to stay calm when things get hard…", autocomplete: "off", "aria-describedby": "th-prac-err" } });
    const known = form.createEl("datalist", { attr: { id: "th-known" } });
    for (const n of new Set(this.known)) known.createEl("option", { value: n });
    box = form.createDiv({ cls: "vk-box" });
    let minutes = 15;
    const minsField = box.createDiv({ cls: "th-quick-field" });
    minsField.createSpan({ text: "Goal each time (small enough for a bad day)", attr: { "aria-hidden": "true" } });
    const minsAt = minsField.createDiv();
    const showMinutes = (): void => {
      minsAt.empty();
      timeSelect(minsAt, { app: this.app, fk: "new-prac-min", question: "How long each time?", placeholder: "How long?", minutes, max: 1439, onSet: (m) => {
        minutes = m;
        showMinutes();
      } });
    };
    showMinutes();
    const often = wrap("How often?").createEl("select");
    for (const [value, text] of [["daily", "Every day"], ["week", "On some days of the week"], ["month", "Once a month"]] as const) often.createEl("option", { value, text });
    const weekField = box.createEl("fieldset", { cls: "th-weekdays th-hidden", attr: { "aria-describedby": "th-prac-err" } });
    weekField.createEl("legend", { text: "Which days? Pick one or more" });
    // Monday first.
    const boxes = [1, 2, 3, 4, 5, 6, 0].map((n) => {
      const l = weekField.createEl("label");
      const box = l.createEl("input", { type: "checkbox", attr: { "aria-label": WEEKDAYS[n] ?? "" } });
      l.createSpan({ text: (WEEKDAYS[n] ?? "").slice(0, 3), attr: { "aria-hidden": "true" } });
      return { n, box };
    });
    const monthField = wrap("Which day of the month?");
    monthField.addClass("th-hidden");
    const monthDay = monthField.createEl("select");
    for (let d = 1; d < LAST_DAY; d++) monthDay.createEl("option", { value: String(d), text: `Day ${d}` });
    monthDay.createEl("option", { value: String(LAST_DAY), text: "Last day" });
    often.addEventListener("change", () => {
      weekField.toggleClass("th-hidden", often.value !== "week");
      monthField.toggleClass("th-hidden", often.value !== "month");
    });
    const readSchedule = (): Schedule =>
      often.value === "week" ? { kind: "week", days: boxes.filter((b) => b.box.checked).map((b) => b.n) } : often.value === "month" ? { kind: "month", day: Number(monthDay.value) } : { kind: "daily" };
    const days = wrap("For how long?").createEl("select");
    days.createEl("option", { value: "0", text: "No end (a routine)" });
    for (const d of [7, 14, 30, 90, 365]) days.createEl("option", { value: String(d), text: `${d} days (a practice)` });
    days.value = "0";
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-prac-err", role: "alert" } });
    const submit = form.createEl("button", { type: "submit", text: "Start today", cls: "mod-cta" });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const clean = practiceName(name.value);
      if (!clean) {
        err.setText("Name it first.");
        name.setAttr("aria-invalid", "true");
        name.focus();
        return;
      }
      const reason = cleanFieldText(why.value);
      if (!reason) {
        err.setText("Write one reason. It's what brings you back on a bad day.");
        name.removeAttribute("aria-invalid");
        why.setAttr("aria-invalid", "true");
        why.focus();
        return;
      }
      const length = Number(days.value);
      const schedule = readSchedule();
      if (schedule.kind === "week" && schedule.days.length === 0) {
        err.setText("Pick at least one day of the week.");
        name.removeAttribute("aria-invalid");
        why.removeAttribute("aria-invalid");
        boxes[0]?.box.focus();
        return;
      }
      const times = turns(schedule, this.today, addDays(this.today, (length || 30) - 1));
      submit.disabled = true;
      void this.onSubmit({
        name: clean, kind: null, minutes, from: this.today, to: length === 0 ? FOREVER : addDays(this.today, length - 1),
        // 80%: a goal of every single day breaks on the first bad one.
        goal: Math.max(1, Math.round(times * 0.8)),
        schedule,
        why: reason,
      })
        .then(() => this.close())
        .catch((e2: unknown) => {
          err.setText(`Could not start it: ${e2 instanceof Error ? e2.message : String(e2)}`);
          submit.disabled = false;
        });
    });
    window.setTimeout(() => name.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
