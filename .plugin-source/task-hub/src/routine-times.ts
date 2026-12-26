import { Modal, Notice } from "obsidian";
import { clockOf, isTime } from "../../shared/clock";
import { timeField } from "../../shared/time-field";
import { shortDate, stamp, stampMs } from "./diary";
import { minuteChoices } from "./focus-modals";
import { addDays } from "./insight";
import type TaskHubPlugin from "./main";
import { cleanFieldText } from "./model";
import { joinSaid } from "./note-log";
import { formatEst } from "./parse";
import { missedDays, type Practice, type RoutineEntry } from "./practice-log";
import { button, todayIso } from "./ui";

/** Enough to find a recent mistake; "Show all" has the rest. */
const SHOWN = 8;
const LONGEST = 24 * 60;

type Editing = { kind: "none" } | { kind: "add"; day: string } | { kind: "edit"; entry: RoutineEntry };

/** Every time of one routine: correct it, delete it, or add one you forgot. All its notes and totals follow. */
export class RoutineTimesModal extends Modal {
  private all = false;

  constructor(private readonly plugin: TaskHubPlugin, private readonly p: Practice) {
    super(plugin.app);
  }

  override onOpen(): void {
    this.modalEl.addClass("th-time-modal");
    this.titleEl.setText(`Times: ${this.p.name}`);
    void this.show({ kind: "none" });
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  private async show(now: Editing): Promise<void> {
    const { contentEl, plugin, p } = this;
    let entries: RoutineEntry[];
    try {
      await plugin.record.settled();
      entries = await plugin.routineEntries(p.name);
    } catch (e: unknown) {
      contentEl.empty();
      contentEl.createEl("p", { cls: "vk-err", text: `Could not read its times: ${e instanceof Error ? e.message : String(e)}`, attr: { role: "alert" } });
      return;
    }
    contentEl.empty();
    if (now.kind === "none") this.list(entries);
    else this.form(now);
  }

  private list(entries: readonly RoutineEntry[]): void {
    const { contentEl, plugin, p } = this;
    const today = todayIso();
    const year = today.slice(0, 4);
    const name = (day: string): string => (day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : shortDate(day, year));

    const top = contentEl.createDiv({ cls: "vk-form" });
    const box = top.createDiv({ cls: "vk-box" });
    const days = new Set(entries.map((e) => e.day)).size;
    box.createEl("p", { cls: "th-times-sum", text: entries.length === 0 ? "Not done yet." : `${formatEst(entries.reduce((n, e) => n + e.minutes, 0))} in all · ${days} ${days === 1 ? "day" : "days"}` });
    if (entries.length > 0) {
      const ul = box.createEl("ul", { cls: "th-entries" });
      for (const e of this.all ? entries : entries.slice(0, SHOWN)) {
        const li = ul.createEl("li");
        const row = li.createEl("button", { cls: "th-entry", attr: { type: "button", "data-fk": `entry-${e.day}-${e.clock}`, title: "Click to edit or delete" } });
        row.createSpan({ cls: "th-entry-day", text: name(e.day) });
        row.createSpan({ cls: "th-entry-time", text: e.end ? `${e.clock}–${e.end.slice(11)}` : "ticked" });
        row.createSpan({ cls: "th-entry-min", text: formatEst(e.minutes) });
        row.createSpan({ cls: "th-entry-said", text: joinSaid(e.what, e.got) });
        row.createSpan({ cls: "th-entry-edit", text: "Edit" });
        row.addEventListener("click", () => void this.show({ kind: "edit", entry: e }));
      }
      if (!this.all && entries.length > SHOWN) button(box, "entry-all", { label: `Show all ${entries.length}`, onClick: () => {
        this.all = true;
        void this.show({ kind: "none" });
      } });
    }

    const missed = missedDays(plugin.practice.book, p.name, today);
    if (missed.length > 0) {
      const lost = top.createDiv({ cls: "vk-box" });
      lost.createEl("p", { text: "Missed. Did you do it and forget to log it? Tap the day." });
      const chips = lost.createDiv({ cls: "th-missed" });
      for (const d of missed.slice(0, 12)) button(chips, `missed-${d}`, { label: name(d), onClick: () => void this.show({ kind: "add", day: d }) }, `Add ${name(d)}`);
    }
    const foot = top.createDiv({ cls: "vk-actions" });
    const add = foot.createEl("button", { cls: "mod-cta", text: "Add a time", attr: { type: "button", "data-fk": "entry-add" } });
    add.addEventListener("click", () => void this.show({ kind: "add", day: today }));
  }

  private form(now: Exclude<Editing, { kind: "none" }>): void {
    const { contentEl, plugin, p } = this;
    const old = now.kind === "edit" ? now.entry : null;
    const back = (): void => void this.show({ kind: "none" });
    const form = contentEl.createEl("form", { cls: "vk-form", attr: { novalidate: "" } });

    const when = form.createDiv({ cls: "vk-box" });
    const dayWrap = when.createEl("label", { cls: "vk-field" });
    dayWrap.createSpan({ text: "Day" });
    const day = dayWrap.createEl("input", { type: "date", attr: { max: todayIso(), "data-fk": "entry-day" } });
    day.value = old?.day ?? (now.kind === "add" ? now.day : todayIso());

    let minutes = old?.minutes ?? p.minutes;
    let quiet = false;
    const row = when.createDiv({ cls: "vk-times" });
    const sum = createEl("p", { cls: "vk-hint", attr: { "aria-live": "polite" } });
    const lengthAt = createDiv();

    /** Minutes from start to end; an end before the start is the next day. */
    const between = (): number | null => {
      if (!isTime(start.value()) || !isTime(end.value())) return null;
      const from = stampMs(`${day.value} ${start.value()}`);
      const to = stampMs(`${day.value} ${end.value()}`);
      return Math.round(((to > from ? to : stampMs(`${addDays(day.value, 1)} ${end.value()}`)) - from) / 60_000);
    };
    const paint = (): void => {
      if (quiet) return;
      const m = between();
      const changed = m !== null && m !== minutes;
      if (m !== null) minutes = m;
      if (changed) drawLength();
      sum.setText(m !== null ? `${start.value()} to ${end.value()}, ${formatEst(m)}.` : isTime(start.value()) ? `From ${start.value()}, ${formatEst(minutes)}.` : `${formatEst(minutes)}, without a start time. That's fine.`);
    };
    const start = timeField(row, { label: "Start", name: "start", value: old ? old.clock : "", optional: true, onChange: () => paint() });
    const end = timeField(row, { label: "End", name: "end", value: old?.end?.slice(11) ?? "", optional: true, onChange: () => paint() });
    const drawLength = (): void => {
      lengthAt.empty();
      minuteChoices(lengthAt, plugin.app, { label: "How long did it take?", usual: [5, 10, 15, 30, 45, 60], max: LONGEST - 1 }, minutes, (m) => {
        minutes = m;
        // A start with a length has an end.
        if (isTime(start.value()) && day.value && end.value() !== "") {
          quiet = true;
          end.set(clockOf(stampMs(`${day.value} ${start.value()}`) + m * 60_000));
          quiet = false;
        }
        paint();
      });
    };
    drawLength();
    when.append(lengthAt, row, sum);
    day.addEventListener("change", paint);
    paint();

    const said = form.createDiv({ cls: "vk-box" });
    const text = (label: string, value: string, placeholder: string): HTMLInputElement => {
      const l = said.createEl("label", { cls: "vk-field" });
      l.createSpan({ text: label });
      const input = l.createEl("input", { type: "text", attr: { placeholder, autocomplete: "off" } });
      input.value = value;
      return input;
    };
    const what = text("What I set out to do", old?.what ?? "", "Optional");
    const got = text("What I got done", old?.got ?? "", "Optional");

    const err = form.createEl("p", { cls: "vk-err", attr: { role: "alert" } });
    const foot = form.createDiv({ cls: "vk-actions" });
    const commit = (to: RoutineEntry | null, done: string): void => {
      save.disabled = true;
      plugin.changeRoutine(p, old, to)
        .then(() => {
          new Notice(done);
          back();
        })
        .catch((e: unknown) => {
          save.disabled = false;
          err.setText(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
        });
    };
    if (old) {
      const drop = foot.createEl("button", { cls: "mod-warning", text: "Delete", attr: { type: "button", "data-fk": "entry-delete" } });
      let sure = false;
      drop.addEventListener("click", () => {
        if (sure) commit(null, `Deleted: ${p.name}, ${shortDate(old.day, todayIso().slice(0, 4))}`);
        sure = true;
        drop.setText("Press again to delete");
      });
    }
    foot.createEl("button", { text: "Back", attr: { type: "button" } }).addEventListener("click", back);
    const save = foot.createEl("button", { cls: "mod-cta", text: "Save", attr: { type: "submit" } });

    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      if (save.disabled) return;
      const [s, t] = [start.value(), end.value()];
      start.setError(s !== "" && !isTime(s) ? "Write a time like 06:30." : s === "" && t !== "" ? "Write the start too, or clear the end." : null);
      end.setError(t !== "" && !isTime(t) ? "Write a time like 07:00." : null);
      if (start.input.hasAttribute("aria-invalid")) return start.input.focus();
      if (end.input.hasAttribute("aria-invalid")) return end.input.focus();
      const from = s === "" ? null : stampMs(`${day.value} ${s}`);
      const length = between() ?? minutes;
      const wrong = day.value === "" ? "Pick the day." : day.value > todayIso() ? "That day is still to come." : length < 1 ? "The time is less than a minute." : length >= LONGEST ? "That's a whole day. Check the times." : from !== null && from + length * 60_000 > Date.now() + 60_000 ? "The end is still in the future." : null;
      err.setText(wrong ?? "");
      if (wrong) {
        day.focus();
        return;
      }
      // A ticked line that already had a clock stays ticked, unless you give it an end.
      const tick = s === "" || (t === "" && old !== null && old.end === null && old.clock === s);
      commit({
        day: day.value, clock: s, minutes: length, end: tick || from === null ? null : stamp(from + length * 60_000),
        what: cleanFieldText(what.value), got: cleanFieldText(got.value),
      }, `Saved: ${p.name}, ${formatEst(length)}`);
    });
    window.setTimeout(() => (old ? start.input : day).focus({ preventScroll: true }), 0);
  }
}
