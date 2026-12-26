import { Modal, type App } from "obsidian";
import { formatDays, formatEst, parseClock, parseDays } from "./parse";

const TIMES: readonly number[] = [10, 15, 30, 45, 60, 90, 120, 180, 240];
const DAYS: readonly number[] = [1, 2, 3, 5, 7, 14];
const OTHER = "other";
const LONGEST = 100 * 60;

export interface TimeSelectOptions {
  app: App;
  fk: string;
  /** The question this time answers. Heads the list, names the field for screen readers, and titles the "Other time" dialog. */
  question: string;
  /** Shown while nothing is chosen. */
  placeholder: string;
  minutes: number | null;
  /** Set to offer days too; `value` is the current number of days, or null. */
  days?: { value: number | null; onSet: (days: number) => void };
  /** Adds "No time" to the list. */
  onClear?: () => void;
  clearLabel?: string;
  max?: number;
  onSet: (minutes: number) => void;
}

/** Common times to pick from, plus "Other time…" to type one that isn't listed. */
export function timeSelect(parent: HTMLElement, o: TimeSelectOptions): HTMLSelectElement {
  const wrap = parent.createEl("label", { cls: "th-field th-time" });
  wrap.createSpan({ cls: "th-sr-only", text: o.question });
  const sel = wrap.createEl("select", { cls: "dropdown", attr: { "data-fk": o.fk, title: o.question } });
  const days = o.days?.value ?? null;
  const current = days !== null ? `${days}d` : o.minutes ? String(o.minutes) : "";

  if (current === "") sel.createEl("option", { value: "", text: o.placeholder });
  const times = sel.createEl("optgroup", { attr: { label: o.question } });
  for (const m of withCurrent(TIMES, days === null ? o.minutes : null)) if (m <= (o.max ?? LONGEST)) times.createEl("option", { value: String(m), text: formatEst(m) });
  if (o.days) {
    const group = sel.createEl("optgroup", { attr: { label: "Days, at your free time a day" } });
    for (const d of withCurrent(DAYS, days)) group.createEl("option", { value: `${d}d`, text: formatDays(d) });
  }
  sel.createEl("option", { value: OTHER, text: "Other time…" });
  if (o.onClear && current !== "") sel.createEl("option", { value: "", text: o.clearLabel ?? "No time" });
  sel.value = current;
  sel.toggleClass("is-unset", current === "");

  sel.addEventListener("change", () => {
    if (sel.value === OTHER) {
      // Closing the dialog without a time leaves the old one in place.
      sel.value = current;
      new OtherTimeModal(o).open();
      return;
    }
    if (sel.value === "") {
      o.onClear?.();
      return;
    }
    const d = parseDays(sel.value);
    if (d !== null) o.days?.onSet(d);
    else o.onSet(Number(sel.value));
  });
  return sel;
}

/** The usual choices, with the current one added in its place when it isn't among them. */
const withCurrent = (list: readonly number[], now: number | null): readonly number[] =>
  now && !list.includes(now) ? [...list, now].sort((a, b) => a - b) : list;

/** What typing a time needs, wherever it's asked from. */
type TypedTime = Pick<TimeSelectOptions, "app" | "question" | "days" | "max" | "onSet">;

export class OtherTimeModal extends Modal {
  constructor(private readonly o: TypedTime) {
    super(o.app);
  }

  override onOpen(): void {
    const { o } = this;
    this.titleEl.setText(o.question);
    const form = this.contentEl.createEl("form", { cls: "th-quick" });
    const box = form.createDiv({ cls: "vk-box" });
    const label = box.createEl("label", { cls: "th-quick-field" });
    label.createSpan({ text: "Time, as hh:mm" });
    const input = label.createEl("input", { type: "text", attr: { placeholder: "01:20", autocomplete: "off", spellcheck: "false", maxlength: "8", enterkeyhint: "done", "aria-describedby": "th-time-hint th-time-err" } });
    box.createEl("p", { cls: "th-quick-hint", text: `0120 or 1:20 is 1h 20m. 25 is 25 minutes.${o.days ? " 4d is 4 days." : ""}`, attr: { id: "th-time-hint" } });
    const err = form.createEl("p", { cls: "th-quick-err", attr: { id: "th-time-err", role: "alert" } });
    form.createEl("button", { type: "submit", text: "Set time", cls: "mod-cta" });
    form.addEventListener("submit", (e: SubmitEvent) => {
      e.preventDefault();
      const max = o.max ?? LONGEST;
      const d = o.days ? parseDays(input.value) : null;
      const m = d === null ? parseClock(input.value) : null;
      if (d === null && (m === null || m > max)) {
        err.setText(m === null ? "Write a time like 01:20." : `Write a time up to ${formatEst(max)}.`);
        input.setAttr("aria-invalid", "true");
        input.focus();
        return;
      }
      this.close();
      if (d !== null) o.days?.onSet(d);
      else if (m !== null) o.onSet(m);
    });
    window.setTimeout(() => input.focus(), 0);
  }

  override onClose(): void {
    this.contentEl.empty();
  }
}
