import { Keymap, MarkdownRenderChild, TFile } from "obsidian";
import { bare, byStart, diary, isWritten, type Diary, type DiaryRow } from "./diary";
import type TaskHubPlugin from "./main";
import { formatEst } from "./parse";
import { TimeModal, sessionList, sessionSum } from "./time-modal";
import { todayIso } from "./ui";

export const DAY_BLOCK = "task-hub-day";

/** The day a block shows: a date written inside it, else the date in the note's name. */
export function blockDate(source: string, path: string): string | null {
  const find = (s: string): string | null => /\d{4}-\d{2}-\d{2}/.exec(s)?.[0] ?? null;
  return find(source) ?? find(path.split("/").pop() ?? "");
}

/** The day's total, and anything from the logs that isn't already a line in this note. Nothing shows twice. */
export class DayBlock extends MarkdownRenderChild {
  private shown = "";

  constructor(el: HTMLElement, private readonly plugin: TaskHubPlugin, private readonly date: string | null, private readonly path: string) {
    super(el);
  }

  override onload(): void {
    this.containerEl.addClass("th-diary");
    this.register(this.plugin.index.onChange(() => void this.render()));
    void this.render();
  }

  private async render(): Promise<void> {
    const { plugin, date, containerEl: el } = this;
    if (date === null) {
      el.setText("This shows one day, so it needs a date: name the note like 2026-12-26, or write the date inside the block.");
      return;
    }
    if (plugin.index.state.status !== "ready") {
      if (this.shown === "") el.setText("Loading…");
      return;
    }
    const whole = diary(date, plugin.focusLog.sessions, plugin.practice.book, plugin.index.tasks());
    const file = plugin.app.vault.getAbstractFileByPath(this.path);
    const text = file instanceof TFile ? await plugin.app.vault.cachedRead(file) : "";
    const d: Diary = { ...whole, rows: whole.rows.filter((r) => !isWritten(r, text)) };
    // Any edit in the vault lands here; most don't change this day.
    const next = JSON.stringify(d);
    if (next === this.shown) return;
    this.shown = next;
    el.empty();
    if (whole.rows.length === 0) el.createDiv({ cls: "th-diary-none", text: date === todayIso() ? "Nothing yet. Focus on a task or tick one off, and it shows here." : "Nothing recorded on this day." });
    else this.fill(el, d);
  }

  private fill(el: HTMLElement, d: Diary): void {
    const sum = [d.minutes > 0 ? `${formatEst(d.minutes)} in all` : "", d.done > 0 ? `${d.done} ${d.done === 1 ? "task" : "tasks"} finished` : ""].filter((s) => s !== "");
    if (sum.length > 0) el.createDiv({ cls: "th-diary-sum", text: sum.join(" · ") });
    const list = el.createDiv({ cls: "th-diary-list", attr: { role: "list" } });
    for (const r of d.rows) this.row(list, r);
  }

  private row(list: HTMLElement, r: DiaryRow): void {
    const row = list.createDiv({ cls: "th-diary-row", attr: { role: "listitem" } });
    row.createSpan({ cls: "th-diary-when", text: r.when ?? "" });
    row.createSpan({ cls: "th-diary-mins", text: r.minutes === null ? "" : formatEst(r.minutes) });
    const what = row.createSpan({ cls: "th-diary-what" });
    const note = r.note;
    if (note === null) what.createSpan({ text: r.name });
    else {
      const open = what.createEl("button", { cls: "th-diary-open", text: r.name, attr: { type: "button", title: `Open ${note.split("/").pop() ?? note}` } });
      open.addEventListener("click", (e: MouseEvent) => void this.plugin.app.workspace.openLinkText(note, this.path, Keymap.isModEvent(e)));
    }
    if (r.done) what.createSpan({ cls: "th-diary-done", text: "Done" });
    if (r.ritual) what.createSpan({ cls: "th-diary-tag", text: "Routine" });
  }
}

/** "How much have I put into this, and when?" Every session of the task whose note this is in. */
export class TimeBlock extends MarkdownRenderChild {
  private shown = "";

  constructor(el: HTMLElement, private readonly plugin: TaskHubPlugin, private readonly path: string) {
    super(el);
  }

  override onload(): void {
    this.containerEl.addClass("th-diary");
    this.register(this.plugin.index.onChange(() => this.render()));
    this.render();
  }

  private render(): void {
    const { plugin, containerEl: el, path } = this;
    if (plugin.index.state.status !== "ready") {
      if (this.shown === "") el.setText("Loading…");
      return;
    }
    const sessions = plugin.focusLog.sessions.filter((s) => !s.ritual && s.note === bare(path)).sort(byStart);
    const task = plugin.index.tasks().find((t) => t.kind === "note" && t.path === path) ?? null;
    const total = sessions.reduce((sum, s) => sum + s.minutes, 0);
    const before = Math.max(0, (task?.spentMinutes ?? 0) - total);
    const next = JSON.stringify([sessions, before, task !== null]);
    if (next === this.shown) return;
    this.shown = next;

    el.empty();
    if (sessions.length === 0) el.createDiv({ cls: "th-diary-none", text: "No time recorded yet. Press Focus on this task in Task Hub." });
    else {
      el.createDiv({ cls: "th-diary-sum", text: sessionSum(sessions) });
      // In a note with several tasks, or steps, say which one it was.
      const several = sessions.some((s) => s.name !== (task?.title ?? sessions[0]?.name));
      sessionList(el, sessions, several ? { head: "What", fill: (cell, s) => cell.setText(task && s.name.startsWith(`${task.title} › `) ? s.name.slice(task.title.length + 3) : s.name) } : undefined);
    }
    if (before > 0) el.createDiv({ cls: "th-diary-none", text: `Plus ${formatEst(before)} from before start and end times were saved.` });
    if (task === null) return;
    const fix = el.createEl("button", { cls: "th-diary-open th-times-fix", text: "Add or correct a time", attr: { type: "button" } });
    // Read again on click: the task may have changed since this was drawn.
    fix.addEventListener("click", () => {
      const now = plugin.index.tasks().find((t) => t.kind === "note" && t.path === path);
      if (now) new TimeModal(plugin, now).open();
    });
  }
}
