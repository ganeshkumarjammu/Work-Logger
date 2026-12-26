import { setIcon } from "obsidian";
import { addDays } from "./insight";
import { DayModal } from "./day-modal";
import type { Task } from "./model";
import { formatDate, todayIso, type PaneHost } from "./ui";

/** Opens the device's own calendar. Where that isn't allowed, the field still takes typing. */
export function openPicker(input: HTMLInputElement): void {
  try {
    input.showPicker();
  } catch {
    input.focus();
  }
}

export function dayName(day: string, today: string): string {
  if (day === "") return "Any day";
  return day === today ? "Today" : day === addDays(today, 1) ? "Tomorrow" : formatDate(day);
}

/** Days picked in an add box. They outlive a redraw, like the half-typed text beside them. */
const picked = new Map<string, string>();

export interface DayChip {
  value(): string;
  reset(): void;
}

/** "Today" with a calendar: click it, pick another day. `start` is the day the box is for; "" is no day. */
export function dayChip(parent: HTMLElement, fk: string, start: string): DayChip {
  const today = todayIso();
  const key = `${fk}|${start}`;
  const value = (): string => picked.get(key) ?? start;
  const chip = parent.createEl("label", { cls: "th-daychip" });
  setIcon(chip.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), "calendar");
  const name = chip.createSpan({ attr: { "aria-hidden": "true" } });
  const input = chip.createEl("input", { type: "date", attr: { "aria-label": "Day for the new task", "data-fk": `${fk}-day`, ...(start === "" || start >= today ? { min: today } : {}) } });
  const paint = (): void => {
    input.value = value();
    name.setText(dayName(value(), today));
    chip.title = value() === "" ? "Pick a day" : `${dayName(value(), today)}. Click to pick another day`;
    chip.toggleClass("is-picked", value() !== start);
  };
  input.addEventListener("click", () => openPicker(input));
  input.addEventListener("change", () => {
    if (input.value === "" || input.value === start) picked.delete(key);
    else picked.set(key, input.value);
    paint();
  });
  paint();
  return { value, reset: () => {
    picked.delete(key);
    paint();
  } };
}

/** A task's date is also the way to change it. */
export function dateButton(parent: HTMLElement, host: PaneHost, task: Task, o: { fk: string; short: string; whole: string; cls?: string }): void {
  const b = parent.createEl("button", { cls: `th-link th-fact th-date ${o.cls ?? ""}`.trim(), attr: { type: "button", title: `${o.whole}. Click to change`, "aria-label": `${o.whole}. Change the dates of “${task.title}”`, "data-fk": `${o.fk}-${task.id}` } });
  setIcon(b.createSpan({ cls: "th-icon", attr: { "aria-hidden": "true" } }), o.short === "" ? "calendar-plus" : "calendar");
  if (o.short) b.createSpan({ text: o.short });
  b.addEventListener("click", () => new DayModal(host, task).open());
}
