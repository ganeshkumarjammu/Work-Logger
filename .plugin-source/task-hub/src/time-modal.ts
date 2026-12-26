import { Modal, Notice } from "obsidian";
import { bare, belongs, byStart, nameOf, shortDate, stamp, stampMs, whatOf, type FocusSession } from "./diary";
import type TaskHubPlugin from "./main";
import { cleanFieldText, type Task } from "./model";
import { formatEst } from "./parse";

const LONGEST = 24 * 60;

/** Start | End | Time, one line per session. Both dates always show, so a night session is never unclear. */
export function sessionList(parent: HTMLElement, sessions: readonly FocusSession[], extra?: { head: string; fill: (cell: HTMLElement, s: FocusSession) => void }): void {
  const year = stamp(Date.now()).slice(0, 4);
  const list = parent.createDiv({ cls: `th-times${extra ? " has-extra" : ""}`, attr: { role: "table", "aria-label": "Time spent" } });
  const head = list.createDiv({ cls: "th-times-row th-times-head", attr: { role: "row" } });
  for (const h of ["Start", "End", "Time", ...(extra ? [extra.head] : [])]) head.createSpan({ text: h, attr: { role: "columnheader" } });
  for (const s of sessions) {
    const row = list.createDiv({ cls: "th-times-row", attr: { role: "row" } });
    for (const at of [s.start, s.end]) {
      const cell = row.createSpan({ attr: { role: "cell" } });
      cell.createSpan({ cls: "th-times-date", text: `${shortDate(at, year)} ` });
      cell.createSpan({ text: at.slice(11) });
    }
    row.createSpan({ text: formatEst(s.minutes), attr: { role: "cell" } });
    if (extra) extra.fill(row.createSpan({ attr: { role: "cell" } }), s);
  }
}

/** "1h 20m in all · 3 sessions · 2 days" */
export function sessionSum(sessions: readonly FocusSession[]): string {
  const days = new Set(sessions.map((s) => s.start.slice(0, 10))).size;
  const n = sessions.length;
  return `${formatEst(sessions.reduce((sum, s) => sum + s.minutes, 0))} in all · ${n} ${n === 1 ? "session" : "sessions"} · ${days} ${days === 1 ? "day" : "days"}`;
}

/** Every session of one task: see them, add one you forgot to start, correct one you forgot to stop. */
export class TimeModal extends Modal {
  constructor(private readonly plugin: TaskHubPlugin, private readonly task: Task) {
    super(plugin.app);
  }

  override onOpen(): void {
    this.modalEl.addClass("th-time-modal");
    this.titleEl.setText(`Time spent: ${this.task.title}`);
    this.show(null);
  }

  override onClose(): void {
    this.contentEl.empty();
  }

  private show(editing: FocusSession | null): void {
    const { contentEl, task, plugin } = this;
    contentEl.empty();
    const mine = plugin.focusLog.sessions.filter((s) => belongs(s, task)).sort(byStart);
    const box = contentEl.createDiv({ cls: "vk-box" });
    if (mine.length === 0) box.createEl("p", { cls: "th-quick-hint", text: "No start and end times yet. Press Focus, or add a time below." });
    else {
      box.createEl("p", { cls: "th-times-sum", text: sessionSum(mine) });
      sessionList(box, mine, {
        head: "Change",
        fill: (cell, s) => {
          const edit = cell.createEl("button", { text: "Edit", attr: { type: "button", "aria-label": `Edit the time from ${s.start}`, "data-fk": "time-edit" } });
          edit.addEventListener("click", () => this.show(s));
        },
      });
    }
    this.form(editing);
  }

  private form(editing: FocusSession | null): void {
    const { contentEl, plugin, task } = this;
    const form = contentEl.createEl("form", { cls: "th-quick" });
    const box = form.createDiv({ cls: "vk-box" });
    box.createEl("h4", { text: editing ? "Correct this time" : "Add time you forgot to record" });
    const whatWrap = box.createEl("label", { cls: "th-quick-field" });
    whatWrap.createSpan({ text: "What did you do?" });
    const what = whatWrap.createEl("input", { type: "text", attr: { placeholder: "e.g. Improved Task Hub", autocomplete: "off" } });
    what.value = editing ? whatOf(editing.name, task.title) : "";
    const pair = (label: string, at: string | null): { date: HTMLInputElement; time: HTMLInputElement } => {
      const set = box.createEl("fieldset", { cls: "th-times-pair" });
      set.createEl("legend", { text: label });
      const date = set.createEl("input", { type: "date", attr: { "aria-label": `${label} date`, required: "" } });
      const time = set.createEl("input", { type: "time", attr: { "aria-label": `${label} time`, required: "", "aria-describedby": "th-times-err" } });
      date.value = (at ?? stamp(Date.now())).slice(0, 10);
      time.value = at?.slice(11) ?? "";
      return { date, time };
    };
    const start = pair("Start", editing?.start ?? null);
    const end = pair("End", editing?.end ?? null);
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-times-err", role: "alert" } });
    const row = form.createDiv({ cls: "th-checkin-actions" });
    const save = row.createEl("button", { type: "submit", cls: "mod-cta", text: editing ? "Save" : "Add time" });

    let startDate = start.date.value;
    start.date.addEventListener("change", () => {
      // The end follows, until it's set to a day of its own.
      if (end.date.value === startDate) end.date.value = start.date.value;
      startDate = start.date.value;
    });
    const read = (): { start: string; end: string; minutes: number } | null => {
      if (!start.date.value || !start.time.value || !end.date.value || !end.time.value) return null;
      const from = `${start.date.value} ${start.time.value}`;
      const to = `${end.date.value} ${end.time.value}`;
      return { start: from, end: to, minutes: Math.round((stampMs(to) - stampMs(from)) / 60_000) };
    };
    const label = editing ? "Save" : "Add time";
    form.addEventListener("input", () => {
      const v = read();
      save.setText(v && v.minutes > 0 && v.minutes <= LONGEST ? `${label}: ${formatEst(v.minutes)}` : label);
    });
    const commit = (to: FocusSession | null, said: string): void => {
      save.disabled = true;
      plugin.changeSession(task, editing, to)
        .then(() => {
          new Notice(said);
          this.close();
        })
        .catch((e: unknown) => {
          save.disabled = false;
          err.setText(`Could not save: ${e instanceof Error ? e.message : String(e)}`);
        });
    };
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const v = read();
      const wrong = v === null ? "Fill in both dates and both times."
        : v.minutes <= 0 ? "The end must be after the start. If it ran past midnight, change the end date."
        : stampMs(v.end) > Date.now() ? "The end is still in the future."
        : v.minutes > LONGEST ? "That's more than 24 hours. Check the dates."
        : null;
      if (v === null || wrong !== null) {
        err.setText(wrong ?? "");
        end.time.focus();
        return;
      }
      commit({ ritual: false, name: nameOf(task.title, cleanFieldText(what.value)), note: bare(task.path), ...v }, `${editing ? "Corrected" : "Added"}: ${formatEst(v.minutes)}`);
    });

    if (!editing) return;
    const drop = row.createEl("button", { type: "button", cls: "mod-warning", text: "Delete", attr: { "data-fk": "time-delete" } });
    let sure = false;
    drop.addEventListener("click", () => {
      if (sure) {
        commit(null, `Deleted: ${formatEst(editing.minutes)}`);
        return;
      }
      sure = true;
      drop.setText("Press again to delete");
    });
    row.createEl("button", { type: "button", text: "Back" }).addEventListener("click", () => this.show(null));
    start.time.focus();
  }
}
