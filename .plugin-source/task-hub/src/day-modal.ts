import { Modal } from "obsidian";
import { checkDay, datesPatch } from "./agenda";
import { openPicker } from "./date-pick";
import { addDays } from "./insight";
import type { Task } from "./model";
import { formatDate, todayIso, type PaneHost } from "./ui";

/** Both dates of a task: the day you'll do it, and the day it must be finished. */
export class DayModal extends Modal {
  constructor(private readonly host: PaneHost, private readonly task: Task) {
    super(host.plugin.app);
  }

  override onOpen(): void {
    const { host, task } = this;
    const today = todayIso();
    this.titleEl.setText("Dates");
    const form = this.contentEl.createEl("form", { cls: "th-quick", attr: { novalidate: "" } });
    form.createEl("p", { cls: "th-day-task", text: task.title });

    const field = (name: string, label: string, value: string | null, quick: readonly (readonly [string, string])[]): HTMLInputElement => {
      const box = form.createDiv({ cls: "vk-box th-datebox" });
      const wrap = box.createEl("label", { cls: "th-quick-field" });
      wrap.createSpan({ text: label });
      const input = wrap.createEl("input", { type: "date", attr: { name, "aria-describedby": "th-day-hint th-day-err" } });
      input.value = value ?? "";
      input.addEventListener("click", () => openPicker(input));
      const row = box.createDiv({ cls: "th-datequick", attr: { role: "group", "aria-label": label } });
      const all = quick.map(([text, day]) => {
        const b = row.createEl("button", { text, attr: { type: "button" } });
        b.addEventListener("click", () => {
          input.value = day;
          input.dispatchEvent(new Event("input"));
        });
        return { b, day };
      });
      const paint = (): void => all.forEach(({ b, day }) => b.setAttr("aria-pressed", String(input.value === day)));
      input.addEventListener("input", paint);
      paint();
      return input;
    };
    const near = [["Today", today], ["Tomorrow", addDays(today, 1)], ["In a week", addDays(today, 7)]] as const;
    const plan = field("day", "Do it on", task.scheduled, [...near, ["No day", ""]]);
    const due = field("deadline", "Deadline: must be finished by", task.due, [...near, ["No deadline", ""]]);

    const hint = form.createEl("p", { cls: "th-quick-hint", attr: { id: "th-day-hint", "aria-live": "polite" } });
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-day-err", role: "alert" } });
    const explain = (): void => {
      err.setText("");
      plan.removeAttribute("aria-invalid");
      const late = checkDay(plan.value, today, due.value || null).message === "late";
      hint.setText(late ? `You plan to do it after its deadline, ${formatDate(due.value)}.` : "It comes onto Today on the day you plan it, or on its deadline.");
      hint.toggleClass("is-late", late);
    };
    for (const i of [plan, due]) i.addEventListener("input", explain);
    explain();

    form.createDiv({ cls: "th-day-actions" }).createEl("button", { type: "submit", text: "Save", cls: "mod-cta" });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const patch = datesPatch(task, plan.value || null, due.value || null);
      if (patch.scheduled && !checkDay(patch.scheduled, today, null).ok) {
        err.setText("The day to do it is over. Pick today or later.");
        plan.setAttr("aria-invalid", "true");
        plan.focus();
        return;
      }
      this.close();
      if (Object.keys(patch).length === 0) return;
      const said = [
        patch.scheduled === undefined ? "" : patch.scheduled ? `do it ${formatDate(patch.scheduled)}` : "no planned day",
        patch.due === undefined ? "" : patch.due ? `deadline ${formatDate(patch.due)}` : "no deadline",
      ].filter((x) => x !== "").join(", ");
      void host.act(`${task.title}: ${said}`, () => host.plugin.apply(task, patch));
    });
    // A deadline without a planned day: that's the date they came to change.
    window.setTimeout(() => (task.due !== null && task.scheduled === null ? due : plan).focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
