import { Modal, type App } from "obsidian";
import { cheer } from "../../shared/bloom";
import { routineCheer, tickPlace } from "./celebrate";
import { shortDate } from "./diary";
import { addDays, daysBetween } from "./insight";
import { minuteChoices } from "./focus-modals";
import { cleanFieldText, type Undo } from "./model";
import { formatEst } from "./parse";
import {
  FOREVER, activePractices, discipline, doneFor, ended, focusedMinutes, isDue, isRitual, lastDue, nextDue, practiceName, quotaOf, replacePlan, tally, yearLines, type Practice, type PracticeBook,
} from "./practice-log";
import { choices } from "../../shared/time-field";
import { usualGoal } from "./routine-file";
import { RoutineTimesModal } from "./routine-times";
import { LAST_DAY, MOST, WEEKDAYS, describeSchedule, formatSchedule, type Schedule } from "./schedule";
import { RitualNoteModal } from "./ritual-note";
import { FIX, type Kind } from "./skill";
import type YuktiPlugin from "./main";
import { openEntries } from "./move-menu";
import { timeSelect } from "./time-select";
import { button, fact, foldSection, lineRow, todayIso, type PaneHost } from "./ui";

/** Minutes of practice still to do today, so the day's plan counts them. */
export function practiceMinutesLeft(book: PracticeBook, today: string): number {
  return activePractices(book, today).reduce((n, p) => n + (isDue(book, p, today) ? p.minutes : 0), 0);
}

export function renderPractice(page: HTMLElement, host: PaneHost): void {
  const store = host.plugin.practice;
  const today = todayIso();
  const active = activePractices(store.book, today);
  // Weekly and monthly ones show from their day until done, and stay for the rest of that day.
  // Those without a day of their own can be ticked on any day, until the week or month has enough.
  const free = (p: Practice): boolean => {
    const q = quotaOf(store.book, p, today);
    return p.schedule.kind === "any" || (q !== null && q.days.length < q.target);
  };
  const shown = active.filter((p) => p.schedule.kind === "daily" || free(p) || isDue(store.book, p, today) || tally(store.book, p, today).today !== null || host.plugin.focus.run?.practice === p.name);
  // One you may do today, but don't have to, doesn't count as left.
  const asked = shown.filter((p) => !free(p) || isDue(store.book, p, today) || tally(store.book, p, today).today !== null);
  const did = asked.filter((p) => tally(store.book, p, today).today !== null).length;
  const sec = foldSection(page, host, { key: "rituals", title: "Routines", tone: "done", count: asked.length > 0 ? `${did} of ${asked.length} done` : "" });
  if (active.length === 0) sec.createEl("p", { cls: "th-empty", text: "Nothing here yet. Add one routine, on set days or on any days, or one skill to practise for 30 days." });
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
  for (const { file, note } of store.all()) {
    if (note.unread === null) continue;
    const says = `${note.name} isn't counted: its plan line can't be read: “${note.unread}”`;
    button(sec, `prac-bad-${note.name}`, { label: `${note.name}: fix its plan line`, icon: "alert-triangle", onClick: () => void host.plugin.openPath(file.path, -1, false) }, `${says}. Open its note`).title = says;
  }
  const daily = active.filter((p) => p.schedule.kind === "daily").length;
  if (daily > 2) sec.createEl("p", { cls: "th-hint", text: `${daily} a day is a lot. One or two get done; five get dropped.` });
  const foot = sec.createDiv({ cls: "th-foot" });
  button(foot, "practice-new", { label: "Add routine", icon: "plus", soft: true, onClick: () => void host.plugin.ritualNotes.kinds().then((kinds) => new PracticeModal(host.plugin.app, today, store.book.practices.map((p) => p.name), async (p, _always, kind) => {
    await host.plugin.addRoutine(p, kind);
    host.refresh();
  }, null, null, kinds).open()) }, "Add a routine or practice");
  if (store.book.practices.length > 0) button(foot, "practice-year", { label: "Year", icon: "calendar", onClick: () => host.go("year") }, "Year: days done, missed and consistency of every routine");
  const { entries } = host.plugin.dayLog;
  const focus = host.plugin.focusDays();
  const total = focusedMinutes(store.book, focus, today, today);
  const week = focusedMinutes(store.book, focus, addDays(today, -6), today);
  if (week > 0) fact(foot, "timer", `${formatEst(total)} today · ${formatEst(week)} in 7 days`, `Focused ${formatEst(total)} today and ${formatEst(week)} in 7 days, tasks and routines together`);
  const now = discipline(store.book, entries, addDays(today, -1), 14);
  if (now.percent !== null) {
    const before = discipline(store.book, entries, addDays(today, -15), 14).percent;
    const trend = before === null || before === now.percent ? "" : now.percent > before ? `, up from ${before}%` : `, down from ${before}%`;
    fact(foot, "flame", `${now.percent}% kept`, `Discipline ${now.percent}%: ${now.kept} of ${now.promised} promises kept in 14 days${trend}`);
  }
}

/** Everything about a routine can be changed here, one that has ended too. */
export function openRoutineEdit(plugin: YuktiPlugin, p: Practice): void {
  const { practice } = plugin;
  const never = !practice.book.sessions.some((s) => s.name === p.name) && plugin.focus.run?.practice !== p.name;
  new PracticeModal(plugin.app, todayIso(), [], (to, always) => plugin.editRoutine(p, to, always), p, never ? async () => {
    await plugin.ritualNotes.plans(p.name, () => []);
    plugin.index.touch();
  } : null).open();
}

/** A turn's day: "Sunday" for weekly ones, "1 Jan" for monthly ones. */
const turnName = (p: Practice, day: string, today: string): string =>
  p.schedule.kind === "week" || (p.schedule.kind === "times" && p.schedule.per === "week") ? (WEEKDAYS[new Date(`${day}T00:00:00`).getDay()] ?? day) : shortDate(day, today.slice(0, 4));

/** Squares shown: a week of days, or enough turns to see a habit. */
const STRIP: Record<Schedule["kind"], number> = { daily: 7, week: 8, month: 12, times: 0, any: 0 };

function renderOne(ul: HTMLElement, host: PaneHost, p: Practice, today: string): void {
  const store = host.plugin.practice;
  const t = tally(store.book, p, today);
  const timedToday = store.timed.filter((s) => s.name === p.name && s.start.startsWith(today));
  const times = (): void => new RoutineTimesModal(host.plugin, p).open();
  /** Undo puts this day's session back as it was, and touches nothing else in the note. */
  const log = (minutes: number): void => {
    const at = tickPlace(ul, p.name);
    const before = t.today?.minutes ?? 0;
    const doc = ul.ownerDocument;
    if (minutes === 0 && t.today !== null) {
      void host.act(`Not done today: ${p.name}`, () => host.plugin.clearRoutineDay(p, today));
      return;
    }
    void host.act(minutes === 0 ? `Not done today: ${p.name}` : `${p.name}: ${formatEst(minutes)} today`, async (): Promise<Undo> => {
      if (minutes > 0) await host.plugin.ritualNotes.make(p);
      await host.plugin.record.ticked(p.name, minutes);
      host.plugin.record.routineSummaries();
      if (minutes > 0) await host.plugin.ritualNotes.relink(p.name, today);
      return async () => {
        await host.plugin.record.ticked(p.name, before);
        host.plugin.record.routineSummaries();
      };
    }, minutes > 0 && before === 0).then((ok) => {
      if (!ok || minutes === 0 || before > 0 || !host.plugin.settings.celebrate) return;
      cheer(doc, at, routineCheer(store.book, p, today, minutes));
    });
  };
  const left = daysBetween(today, p.to) + 1;
  const timing = host.plugin.focus.run?.practice === p.name;
  const { row, facts, side, meta } = lineRow(ul, `prac-${p.name}`, p.name, (line) => {
    const check = line.createEl("input", { type: "checkbox", cls: "th-check", attr: { "aria-label": `Practised ${p.name} today`, "data-fk": `prac-${p.name}` } });
    check.checked = t.today !== null;
    check.addEventListener("change", () => log(check.checked ? p.minutes : 0));
  });
  row.toggleClass("is-done", t.today !== null);
  row.addClass("th-routine");

  const due = lastDue(p, today);
  const often = p.schedule.kind === "daily" ? "a day" : describeSchedule(p.schedule);
  const goal = `Goal ${formatEst(p.minutes)}${p.schedule.kind === "times" ? "," : ""} ${often}`;
  const week = new Set(store.book.sessions.filter((s) => s.name === p.name && s.date > addDays(today, -7) && s.date <= today).map((s) => s.date)).size;
  const q = quotaOf(store.book, p, today);
  const span = p.schedule.kind === "times" ? p.schedule.per : "";
  const [short, count] = q ? [`${q.days.length}/${q.target}`, `${q.days.length} of ${q.target} this ${span}`] : !isRitual(p) && p.schedule.kind !== "any"
    ? [`${t.days}/${p.goal}`, `${t.days} of ${p.goal} ${p.schedule.kind === "daily" ? "days" : "times"}`]
    : p.schedule.kind === "daily" ? [`${week}/7`, `${week} of the last 7 days`] : [`${t.days}×`, `Done ${t.days} ${t.days === 1 ? "time" : "times"}`];
  // Said as the next small step, never as a telling-off: that's what brings you back.
  const late = t.today ? "" : q ? (isDue(store.book, p, today) ? `Today keeps this ${span} whole` : "") : due !== null && due < today ? `Due since ${turnName(p, due, today)}. Late still counts` : t.missedYesterday ? "Never miss twice: 5 minutes counts" : "";
  if (late) fact(facts, "alert-triangle", "", late, "th-late");
  fact(facts, "check", short, count);
  fact(facts, "clock", formatEst(p.minutes), goal);

  const year = yearLines({ practices: store.book.practices.filter((x) => x.name === p.name), sessions: store.book.sessions.filter((x) => x.name === p.name) }, Number(today.slice(0, 4)), today)[0];
  const total = store.book.sessions.reduce((n, s) => n + (s.name === p.name ? s.minutes : 0), 0);
  if (p.why) meta.createSpan({ cls: "th-row-why", text: p.why });
  if (late) meta.createSpan({ cls: "th-nudge", text: late });
  const skill = store.find(p.name)?.note.skill;
  const scores = skill?.scores ?? [];
  if (skill?.last) meta.createSpan({ cls: "th-row-why", text: `${skill.last.fix ? "Next time" : "Last time"}: ${skill.last.words}` });
  if (scores.length > 0) meta.createSpan({ text: `Score ${scores.length > 1 ? `${scores[0]?.score ?? ""} → ` : ""}${scores[scores.length - 1]?.score ?? ""}`, attr: skill?.test ? { title: skill.test } : {} });

  // Its last turns as they really went: filled = done, hollow = still open. The rest of the numbers are one hover away, and in Year.
  const strip: string[] = [];
  for (let d = due; d !== null && strip.length < STRIP[p.schedule.kind]; d = lastDue(p, addDays(d, -1))) strip.unshift(d);
  if (strip.length > 0) {
    const did = new Set(strip.filter((d) => doneFor(store.book, p, d)));
    const words = isRitual(p) ? `${did.size} of ${strip.length}${p.schedule.kind === "daily" ? " days" : ""}` : count;
    const all = [words, total > 0 ? `${formatEst(total)} in total` : "", year && year.percent !== null ? `${today.slice(0, 4)}: ${year.done} done, ${year.missed} missed, ${year.percent}%` : ""].filter((x) => x !== "").join(" · ");
    const box = meta.createSpan({ cls: "th-strip", attr: { title: all } });
    const dots = box.createSpan({ cls: "th-days", attr: { role: "img", "aria-label": `Done ${did.size} of the last ${strip.length} ${p.schedule.kind === "daily" ? "days" : "times"}` } });
    for (const d of strip) dots.createSpan({ cls: `th-day${did.has(d) ? " is-on" : ""}${d === due ? " is-today" : ""}` });
    box.createSpan({ text: words });
  }
  if (strip.length === 0) {
    const box = meta.createSpan({ cls: "th-strip", attr: total > 0 ? { title: `${formatEst(total)} in total` } : {} });
    if (q && q.target <= 12) {
      const dots = box.createSpan({ cls: "th-days", attr: { "aria-hidden": "true" } });
      for (let i = 0; i < q.target; i++) dots.createSpan({ cls: `th-day${i < q.days.length ? " is-on" : ""}` });
    }
    box.createSpan({ text: count });
  }
  meta.createSpan({ text: `${formatEst(p.minutes)}${span ? "," : ""} ${often}` });
  if (!isRitual(p)) meta.createSpan({ text: left === 1 ? "Last day" : `${left} days left` });

  // Picking a time means "I did this much today", so before that it asks instead of showing a number.
  const done = meta.createDiv({ cls: "th-timed" });
  // Timed today: its start and end are what's changed, so every note stays right.
  if (timedToday.length > 0) button(done, `prac-min-${p.name}`, { label: `${formatEst(t.today?.minutes ?? 0)} · Edit`, icon: "pencil", onClick: times }, `Edit today's times of ${p.name}`);
  else timeSelect(done, { app: host.plugin.app, fk: `prac-min-${p.name}`, question: `How long did you do ${p.name} today?`, placeholder: "Log time", minutes: t.today?.minutes ?? null, max: 1439, onSet: log });
  button(side, `prac-note-${p.name}`, { label: "Write a note", icon: "pencil", iconOnly: true, onClick: () => new RitualNoteModal(host.plugin, p, today).open() }, `Write a note about ${p.name}`).title = "Write a note. It's kept in this routine's own note";
  if (timing) button(side, `prac-time-${p.name}`, { label: "Stop timer", icon: "square", primary: true, onClick: () => host.plugin.openStop() });
  else button(side, `prac-time-${p.name}`, { label: "Start", icon: "play", onClick: () => host.plugin.focusOnPractice(p) }, `Start the timer for ${p.name}`);
  button(done, `prac-times-${p.name}`, { label: "Times", icon: "list", onClick: times }, `Every time of ${p.name}: edit, delete, or add a day you forgot`);
  button(side, `prac-stop-${p.name}`, { label: "More", icon: "more-horizontal", iconOnly: true, onClick: (at) => openEntries(at, [
    { title: "Edit this routine…", icon: "settings-2", run: () => openRoutineEdit(host.plugin, p) },
    ...(skill?.kind ? [] : [{ title: "Choose its kind…", icon: "shapes", run: () => {
      void host.plugin.ritualNotes.kinds().then((kinds) => openEntries(at, kinds.map((k) => ({ title: k.name, icon: "plus", run: () => {
        void host.act(`Added to the note of ${p.name}: ${k.name}`, async (): Promise<Undo | null> => {
          const back = await host.plugin.ritualNotes.setKind(p, k, "");
          await host.plugin.ritualNotes.open(p);
          return back;
        });
      } }))));
    } }]),
    { title: "Open its note", icon: "file-text", run: () => void host.plugin.ritualNotes.open(p) },
    ...(p.to > today ? [{ title: isRitual(p) ? "End this routine" : "End this practice", icon: "archive", run: () => {
    void host.act(`Ended: ${p.name}`, async (): Promise<Undo> => {
      const stopped = ended(p, today, t.today !== null);
      await host.plugin.ritualNotes.plans(p.name, (all) => replacePlan(all, p, stopped));
      host.plugin.record.routineSummaries();
      return async () => {
        await host.plugin.ritualNotes.plans(p.name, (all) => replacePlan(all, stopped, p));
        host.plugin.record.routineSummaries();
      };
    });
  } }] : [])]) }, `More for ${p.name}`);
}

/** Adds a routine, or with `old` changes everything about one. */
export class PracticeModal extends Modal {
  constructor(app: App, private readonly today: string, private readonly known: readonly string[], private readonly onSubmit: (p: Practice, always: boolean, kind: { kind: Kind; test: string } | null) => Promise<void>, private readonly old: Practice | null = null, private readonly onDelete: (() => Promise<void>) | null = null, private readonly kinds: readonly Kind[] = []) {
    super(app);
  }

  override onOpen(): void {
    const { old } = this;
    this.titleEl.setText(old ? `Edit: ${old.name}` : "Add a routine or practice");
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
    if (!old) for (const n of new Set(this.known)) known.createEl("option", { value: n });
    name.value = old?.name ?? "";
    why.value = old?.why ?? "";
    box = form.createDiv({ cls: "vk-box" });
    let minutes = old?.minutes ?? 5;
    minuteChoices(box.createDiv({ cls: "vk-form" }), this.app, { label: "How long each time? (small enough for a bad day)", usual: [5, 10, 15, 30, 45, 60], max: 1439 }, minutes, (m) => {
      minutes = m;
    });
    const often = wrap("How often?").createEl("select");
    for (const [value, text] of [["daily", "Every day"], ["week", "On chosen days of the week"], ["month", "On one day of the month"], ["times", "A number of times, on any days"], ["any", "No particular day, just count it"]] as const) often.createEl("option", { value, text });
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
    const anyField = box.createDiv({ cls: "th-quick-pair th-hidden" });
    const pick = (label: string): HTMLSelectElement => {
      const l = anyField.createEl("label", { cls: "th-quick-field" });
      l.createSpan({ text: label });
      return l.createEl("select");
    };
    const howMany = pick("How many times?");
    const per = pick("In a");
    for (const x of ["week", "month"] as const) per.createEl("option", { value: x, text: x === "week" ? "Week" : "Month" });
    const span = (): "week" | "month" => (per.value === "month" ? "month" : "week");
    const fillTimes = (n: number): void => {
      howMany.empty();
      for (let i = 1; i <= MOST[span()]; i++) howMany.createEl("option", { value: String(i), text: String(i) });
      howMany.value = String(Math.min(n, MOST[span()]));
    };
    fillTimes(2);
    per.addEventListener("change", () => fillTimes(Number(howMany.value)));
    const hint = box.createEl("p", { cls: "th-hint th-hidden", attr: { "aria-live": "polite" } });
    const showFields = (): void => {
      weekField.toggleClass("th-hidden", often.value !== "week");
      monthField.toggleClass("th-hidden", often.value !== "month");
      anyField.toggleClass("th-hidden", often.value !== "times");
      hint.toggleClass("th-hidden", often.value !== "times" && often.value !== "any");
      hint.setText(often.value === "any" ? "Tick it whenever you do it. No day is ever missed." : `Tick it on any day. Only a ${span()} that ends short counts as missed.`);
    };
    for (const el of [often, per]) el.addEventListener("change", showFields);
    if (old) {
      often.value = old.schedule.kind;
      if (old.schedule.kind === "week") for (const b of boxes) b.box.checked = old.schedule.days.includes(b.n);
      if (old.schedule.kind === "month") monthDay.value = String(old.schedule.day);
      if (old.schedule.kind === "times") {
        per.value = old.schedule.per;
        fillTimes(old.schedule.times);
      }
      showFields();
    }
    const readSchedule = (): Schedule =>
      often.value === "week" ? { kind: "week", days: boxes.filter((b) => b.box.checked).map((b) => b.n) } : often.value === "month" ? { kind: "month", day: Number(monthDay.value) }
        : often.value === "times" ? { kind: "times", times: Number(howMany.value), per: span() } : often.value === "any" ? { kind: "any" } : { kind: "daily" };
    // Changed days count from today, unless the old ones were never right.
    const scopeAt = box.createDiv({ cls: "vk-form th-hidden" });
    let always = false;
    choices(scopeAt, { label: "The new days count", options: [{ value: "now", label: "From today" }, { value: "always", label: "From the start (it was a mistake)" }], value: "now", onChange: (v) => {
      always = v === "always";
    } });
    const running = old !== null && old.to >= this.today && old.from < this.today;
    const showScope = (): void => void scopeAt.toggleClass("th-hidden", !(running && old !== null && formatSchedule(readSchedule()) !== formatSchedule(old.schedule)));
    for (const el of [often, monthDay, howMany, per, ...boxes.map((b) => b.box)]) el.addEventListener("change", showScope);

    const days = wrap("For how long?").createEl("select");
    days.createEl("option", { value: "0", text: "No end (a routine)" });
    if (old) days.createEl("option", { value: "date", text: "Until a day…" });
    else for (const d of [7, 14, 30, 90, 365]) days.createEl("option", { value: String(d), text: `${d} days (a practice)` });
    days.value = old && !isRitual(old) ? "date" : "0";
    const pickDay = (label: string, value: string): HTMLInputElement => {
      const input = wrap(label).createEl("input", { type: "date", attr: { "aria-describedby": "th-prac-err" } });
      input.value = value;
      return input;
    };
    const until = old ? pickDay("Last day", isRitual(old) ? "" : old.to) : null;
    const since = old ? pickDay("First day", old.from) : null;
    const showUntil = (): void => void until?.parentElement?.toggleClass("th-hidden", days.value !== "date");
    days.addEventListener("change", () => {
      showUntil();
      if (days.value === "date") until?.focus();
    });
    showUntil();
    // Each kind gets better in its own way, so it decides what's asked after each time.
    let picked: Kind | null = null;
    let test: HTMLInputElement | null = null;
    if (this.kinds.length > 0) {
      box = form.createDiv({ cls: "vk-box" });
      const kind = wrap("What kind is it?").createEl("select", { attr: { "data-fk": "prac-kind" } });
      kind.createEl("option", { value: "", text: "Any other: just tick it" });
      this.kinds.forEach((k, i) => kind.createEl("option", { value: String(i), text: k.name }));
      const asks = box.createEl("p", { cls: "th-hint th-hidden", attr: { "aria-live": "polite" } });
      const field = (test = wrap("My number (optional)").createEl("input", { type: "text", attr: { autocomplete: "off" } }));
      const show = (): void => {
        picked = kind.value === "" ? null : (this.kinds[Number(kind.value)] ?? null);
        asks.toggleClass("th-hidden", picked === null);
        asks.setText(picked ? `Asked after each time: ${picked.ask || FIX}` : "");
        field.parentElement?.toggleClass("th-hidden", !picked || picked.example === null);
        field.setAttr("placeholder", picked?.example ? `e.g. ${picked.example}` : "");
      };
      kind.addEventListener("change", show);
      show();
    }
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-prac-err", role: "alert" } });
    const submit = form.createEl("button", { type: "submit", text: old ? "Save" : "Start today", cls: "mod-cta" });
    this.removeButton(form, err);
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
      const from = since ? since.value : this.today;
      const to = days.value === "date" ? (until?.value ?? "") : length === 0 ? FOREVER : addDays(this.today, length - 1);
      const wrong = from === "" ? { at: since, say: "Pick the first day." } : from > this.today ? { at: since, say: "The first day can't be in the future." } : to === "" ? { at: until, say: "Pick the last day, or choose No end." } : to < from ? { at: until, say: "The last day is before the first." } : null;
      if (wrong) {
        err.setText(wrong.say);
        wrong.at?.focus();
        return;
      }
      const same = old !== null && old.from === from && old.to === to && formatSchedule(old.schedule) === formatSchedule(schedule);
      submit.disabled = true;
      void this.onSubmit({
        name: clean, minutes, from, to,
        goal: same ? old.goal : usualGoal({ schedule, from, to }),
        schedule,
        why: reason,
      }, always, picked === null ? null : { kind: picked, test: cleanFieldText(test?.value ?? "") })
        .then(() => this.close())
        .catch((e2: unknown) => {
          err.setText(`${old ? "Not saved" : "Could not start it"}: ${e2 instanceof Error ? e2.message : String(e2)}`);
          submit.disabled = false;
        });
    });
    window.setTimeout(() => name.focus(), 0);
  }

  /** Only for one that was never done: made by mistake. */
  private removeButton(form: HTMLElement, err: HTMLElement): void {
    const { onDelete } = this;
    if (!onDelete) return;
    const drop = form.createEl("button", { cls: "mod-warning", text: "Delete this routine", attr: { type: "button" } });
    let sure = false;
    drop.addEventListener("click", () => {
      if (!sure) {
        sure = true;
        drop.setText("Press again to delete. Its note stays");
        return;
      }
      onDelete().then(() => this.close()).catch((e: unknown) => err.setText(`Not deleted: ${e instanceof Error ? e.message : String(e)}`));
    });
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
